const ext = oc.extension();
const { run, stay, gate, ask, sleep, tick, problem, work, Stopped, readInventory, data, roomId, roomName, rights, onVisit } = ext.parts;

const MONSTER_PLANT = "16 ";
const SEED = 19;
const FLOOR = 10;
const GROWN = 7;
const TREAT_PAUSE = 700;
const ASK_PAUSE = 400;
const REFUSALS = 3;
const REFUSED = ["No pets in this hotel", "No pets in this room", "Too many pets in this room", "No free tile", "This tile is not free", "You have too many pets here"];

const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const known = ext.state({ info: {} });

const plants = () =>
  (ext.game.room?.users ?? []).filter(({ kind, figure }) => kind === "pet" && String(figure ?? "").startsWith(MONSTER_PLANT)).map((user) => {
    const pet = ext.game.session?.userDataManager?.getPetUserData?.(user.id);
    const info = known.info[user.id];
    const level = pet?.petLevel || info?.level || 0;
    const dead = Boolean(pet?.canRevive);
    return {
      id: user.id, index: user.index, name: user.name, figure: user.figure, x: user.x, y: user.y, level, dead,
      grown: level >= (info?.most || GROWN),
      owner: pet?.ownerName ?? "", mine: Boolean(pet) && pet.ownerId === ext.game.me?.id, rarity: pet?.rarityLevel ?? 0,
      breeds: Boolean(pet?.canBreed) && !dead, open: Boolean(pet?.hasBreedingPermission), info,
    };
  });
const stateOf = ({ dead, grown }) => (dead ? "Dead" : grown ? "Fully grown" : "Growing");

// The client opens its own window for every plant it hears about, so the ones asked for here are kept from it.
const asked = new Set();
ext.packets.intercept("in", "PetInfo", (message) => {
  const { petId, level, maxLevel, remainingWellBeingSeconds, maxWellBeingSeconds, remainingGrowingSeconds } = message.values;
  known.info = { ...known.info, [petId]: { at: Date.now(), level, most: maxLevel, water: remainingWellBeingSeconds, full: maxWellBeingSeconds, growing: remainingGrowingSeconds } };
  if (asked.delete(petId)) message.block();
});
const left = (info, key) => (info?.[key] > 0 ? Math.max(0, info[key] - Math.floor((Date.now() - info.at) / 1000)) : 0);
const lasts = (seconds) => {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return minutes < 2880 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.floor(minutes / 1440)} d ${Math.floor(minutes / 60) % 24} h`;
};

const answered = (...args) => ask(...args).catch((error) => {
  if (error instanceof Stopped) throw error;
  return null;
});
// One plant at a time, and only while it is still there and still what it was.
async function each(title, list, wanted, send, question) {
  if (work.busy) return;
  await run(title, [title], async (step) => {
    stay();
    if (question && !(await ext.ui.confirm(question.text, { title: roomName(), yes: question.yes, no: "Cancel" }))) throw new Stopped("Stopped");
    await step(title, list.length);
    let refused = 0;
    for (const { id, name } of list) {
      await gate();
      const plant = plants().find((each) => each.id === id);
      if (plant && wanted(plant)) {
        work.note = name;
        const why = await send(plant);
        refused = why ? refused + 1 : 0;
        if (why) problem(name, why);
        if (refused >= REFUSALS) throw new Error("The hotel refuses it");
      }
      tick();
    }
  });
}

const alive = ({ dead }) => !dead;
const treat = (list = plants()) => each("Treating plants", list.filter(alive), alive, async ({ id }) => {
  await ext.parts.turn("other");
  ext.packets.send("RespectPet", id);
  await sleep(TREAT_PAUSE);
});
const askTimes = (list = plants()) => each("Asking for times", list, () => true, async ({ id }) => {
  asked.add(id);
  const answer = await answered("other", "GetPetInfo", [id], "PetInfo", { where: ({ values }) => values.petId === id, tries: 2 });
  asked.delete(id);
  await sleep(ASK_PAUSE);
  return answer ? "" : "No answer";
});
// The client only offers it to the owner of the plant, in a room of their own.
const compostable = (plant) => plant.dead && plant.mine && Boolean(ext.game.room?.isOwner);
const compost = (list = plants()) => {
  const dead = list.filter(compostable);
  return each("Composting", dead, compostable, async ({ id, index }) =>
    (await answered("other", "CompostPlant", [id], "UserRemove", { where: ({ values }) => Number(values.id) === index, tries: 1 })) ? "" : "Not composted",
  { text: `Compost ${many(dead.length, "dead plant")} of yours in ${roomName()}? They are gone after that.`, yes: "Compost" });
};
const switchable = (open) => (plant) => plant.mine && plant.breeds && plant.open !== open;
const setBreeding = (open, list = plants()) =>
  each(open ? "Allowing breeding" : "Stopping breeding", list.filter(switchable(open)), switchable(open), async ({ id }) =>
    (await answered("other", "TogglePetBreedingPermission", [id], "PetStatusUpdate", { where: ({ values }) => values.petId === id, tries: 1 })) ? "" : "Not changed");

// Seeds are furni: they are put on a tile, and then planted there.
const bag = ext.state({ seeds: [], read: false, reading: false });
async function readSeeds() {
  if (bag.reading) return;
  bag.reading = true;
  try {
    const kinds = new Map();
    for (const { id, type, wall, category } of await readInventory()) {
      if (wall || category !== SEED) continue;
      if (!kinds.has(type)) kinds.set(type, { type, name: data()?.getFloorItemData(type)?.localizedName || "Plant seed", own: [] });
      kinds.get(type).own.push(id);
    }
    Object.assign(bag, { read: true, seeds: [...kinds.values()].sort((a, b) => b.own.length - a.own.length) });
  } catch (error) {
    ext.fail(error, "reading your inventory");
  } finally {
    bag.reading = false;
  }
}

const tileKey = (x, y) => `${x} ${y}`;
// The floor of the room: which tiles there are, and which have something on them.
function floorPlan() {
  const map = ext.game.engine?.getFurniStackingHeightMap?.(roomId());
  const { room } = ext.game;
  const [tiles, taken] = [new Set(), new Set()];
  if (!map || !room) return { tiles, taken, left: 0, top: 0, width: 0, height: 0 };
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.validateLocation(x, y, 1, 1, 0, 0, 0, 0, true)) tiles.add(tileKey(x, y));
  for (const { typeId, x, y, dir } of room.furni) {
    const info = data()?.getFloorItemData(typeId);
    const [w, h] = [info?.tileSizeX || 1, info?.tileSizeY || 1];
    const [wide, high] = dir % 4 === 2 ? [h, w] : [w, h];
    for (let at = 0; at < wide * high; at++) taken.add(tileKey(Math.floor(x) + (at % wide), Math.floor(y) + Math.floor(at / wide)));
  }
  for (const { x, y } of room.users) taken.add(tileKey(Math.round(x), Math.round(y)));
  const spots = [...tiles].map((key) => key.split(" ").map(Number));
  const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)];
  const [first, top] = [Math.min(...xs), Math.min(...ys)];
  return { tiles, taken, left: first, top, width: Math.max(...xs) - first + 1, height: Math.max(...ys) - top + 1 };
}

async function plant({ type, name, own }, tiles) {
  if (work.busy) return;
  await run("Planting", ["Planting"], async (step) => {
    stay();
    await step("Planting", tiles.length);
    let why = "";
    const off = ext.packets.intercept("in", "PetPlacingError", ({ values }) => (why = REFUSED[values.errorCode] ?? "Refused"));
    const seeds = [...own];
    let refused = 0;
    try {
      for (const [x, y] of tiles) {
        await gate();
        why = "";
        const { tiles: floor, taken } = floorPlan();
        const free = floor.has(tileKey(x, y)) && !taken.has(tileKey(x, y));
        let planted = false;
        if (!seeds.length) throw new Error("You have no more seeds");
        if (free) {
          const put = await answered("place", "PlaceObject", [seeds[0], FLOOR, "", x, y, 0], "ObjectAdd", { where: ({ values: { data: item } }) => item?.type === type && item.x === x && item.y === y, tries: 1 });
          if (put) {
            seeds.shift();
            const { id } = put.values.data;
            planted = Boolean(await answered("other", "UseFurniture", [id, 0], "ObjectRemove", { where: ({ values }) => Number(values.id) === id, tries: 1 }));
            why ||= planted ? "" : "The seed is there, but did not grow";
          }
        }
        if (!planted) problem(`${name} at ${x}, ${y}`, free ? why || "Refused" : "This tile is not free");
        refused = planted || !free ? 0 : refused + 1;
        if (refused >= REFUSALS) throw new Error("The hotel refuses it");
        tick();
        await sleep(ASK_PAUSE);
      }
    } finally {
      off();
    }
  });
  await readSeeds();
}

onVisit((named) => named || (known.info = {}));

ext.parts = { ...ext.parts, many, plants, stateOf, known, left, lasts, treat, askTimes, compost, compostable, setBreeding, switchable, bag, readSeeds, tileKey, floorPlan, plant, mayPlant: rights };
