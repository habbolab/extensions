const ext = oc.extension();
const { run, problem, tick, room, whole, stay, rights, heightAt, store, STEPS, begin, put, empty, stepAside, workRoom, progressOf, pickUp, enter, kindOf, readBoxes, tilesOf, tileKey, DISABLER, STACKING, setState, layCarpet, moveTo, Placer, modern, titleOf, where, copySection, backUp, roomName, hotel, Stopped } = ext.parts;

// Asks for a tile: the next click on the floor or on a furni tells which, and does nothing else.
const asking = ext.state({ text: "" });
let answer = null;
const click = (tile, item) => {
  const done = answer;
  answer = null;
  asking.text = "";
  done?.(tile, item);
};
ext.packets.intercept("out", "MoveAvatar", (message) => {
  if (!answer) return;
  message.block();
  const [x, y] = message.args.map(Number);
  click([x, y]);
});
ext.packets.intercept("out", ["ClickFurni", "UseFurniture"], (message) => {
  if (!answer) return;
  const item = room.floor.get(Number(message.args[0]));
  if (!item) return;
  message.block();
  click([item.x, item.y], item);
});
const askTile = (text) =>
  new Promise((done, failed) => {
    answer?.(null);
    asking.text = text;
    answer = (tile) => (tile ? done(tile) : failed(new Stopped("Stopped")));
  });
const askItem = (text) =>
  new Promise((done, failed) => {
    answer?.(null);
    asking.text = text;
    answer = (tile, item) => (item ? done(item) : failed(tile ? new Error("That is not a furni") : new Stopped("Stopped")));
  });
const askArea = async () => {
  const [a, b] = await askTile("Click the first corner");
  const [c, d] = await askTile("Click the corner across");
  return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(a - c) + 1, h: Math.abs(b - d) + 1 };
};

const count = (number) => `${number.toLocaleString("en")} furni`;
// Asks before furni that stands somewhere is touched, and says in which room that is.
async function agree(text, yes) {
  if (!(await ext.ui.confirm(text, { yes }))) throw new Stopped("Stopped");
}
// The room it was asked in, which has to be the room it happens in.
async function here() {
  await whole();
  const { id } = room;
  return () => {
    if (room.id !== id || room.leaving) throw new Error("You went to another room");
  };
}

const takeSection = async (title) => copySection(title, await askArea());

const shiftTo = ({ area, base = 0 }, [x, y]) => [x - area.x, y - area.y, (heightAt(x, y) ?? 0) - base];
const moved = (item, [dx, dy, dz]) => ({ ...item, x: item.x + dx, y: item.y + dy, z: Math.round((item.z + dz) * 100) / 100 });

// A variable that is here already, by the name it has: a second one with that name is refused.
async function reuse(builder) {
  const boxes = builder.boxes.filter(({ kind, text }) => kind === "variable" && text);
  const standing = [...room.floor.values()].filter(({ name }) => kindOf(name) === "variable");
  if (!boxes.length || !standing.length) return;
  const free = (await readBoxes(standing.map(({ id }) => id))).filter(({ id }) => ![...builder.ids.values()].includes(id));
  for (const box of boxes) {
    if (builder.here(box.id) !== null) continue;
    const at = free.findIndex((each) => each.name === box.name && each.text === box.text);
    if (at < 0) continue;
    const [found] = free.splice(at, 1);
    builder.link(box.id, found.id);
    if (box.vars.length === 0) builder.saved.add(box.id);
  }
}
// What the wired of a section uses outside of it: the same furni in its own room, else a copy next to it.
async function outside(builder, record, tile) {
  const wanted = (record.outside ?? []).filter(({ id }) => builder.here(id) === null);
  const missing = [];
  for (const item of wanted) {
    if (room.id === record.room && room.floor.get(item.id)?.name === item.name) builder.link(item.id, item.id);
    else missing.push(item);
  }
  if (!missing.length || !tile) return missing;
  for (const item of missing) {
    const { id, why } = await builder.placer.floor({ ...item, x: tile[0], y: tile[1] }, builder.sources);
    if (id) builder.link(item.id, id);
    else problem(titleOf(item.name), why, "outside the section");
  }
  return missing;
}

// The room it was asked in is held from the first moment on, also while the inventory is still coming.
const bound = (progress) => {
  stay();
  progress.room = room.id;
  return progress;
};

async function paste(record, tile, options, step, progress, prepare) {
  await begin(progress, step);
  if (!tile.every(Number.isInteger) || heightAt(...tile) === null) throw new Error("That is not a tile of the floor");
  const shift = shiftTo(record, tile);
  Object.assign(progress, { tile });
  await store.put("builds", progress);
  if (options.backup && options.moves && !progress.ids.length) await backUp(step);
  await stepAside();
  const spot = empty(new Set(record.floor.map((item) => moved(item, shift)).flatMap(tilesOf).map(([x, y]) => tileKey(x, y))));
  await put(record, progress, options, step, {
    shift,
    spot,
    prepare: async (builder) => {
      await prepare?.(builder);
      await reuse(builder);
      await outside(builder, record, options.outside);
    },
  });
  progress.done = true;
  await store.put("builds", progress);
}
const elsewhere = (record) => (record.outside ?? []).some(({ id, name }) => room.id !== record.room || room.floor.get(id)?.name !== name);
async function pasteSection(record, options, tile) {
  const still = await here();
  const to = tile ?? (await askTile("Click the tile of the first corner"));
  const beside = record.outside?.length && elsewhere(record) ? await askTile("Click an empty tile for the furni from outside the section") : null;
  still();
  // Kept with what was built, for going on after a stop.
  const all = { ...options, outside: beside };
  return run(`Pasting ${record.title}`, STEPS, (step) => paste(record, to, all, step, bound(progressOf(record, all))));
}

const within = ({ x, y, w, h }) => (item) => item.x >= x && item.x < x + w && item.y >= y && item.y < y + h;
const same = (a, b) => a.x === b.x && a.y === b.y && Math.abs(a.z - b.z) < 0.006;
// The furni of a copy that stands in that part already, and what else is there.
function compare(copy, area) {
  const left = new Map([...room.floor.values()].filter(within(area)).filter(({ name }) => name !== DISABLER).map((item) => [item.id, item]));
  const pairs = [];
  for (const item of copy.filter(({ name }) => !STACKING.has(name))) {
    const found = [...left.values()].find((each) => [item.name, item.was].includes(each.name) && same(each, item));
    if (!found) continue;
    left.delete(found.id);
    pairs.push([item.id, found.id]);
  }
  return { left, pairs };
}
// Makes a section that is here already the same as its copy: what fits stays, the rest goes.
async function updateSection(record, options, tile, { disabler, switched } = {}) {
  const still = await here();
  const to = tile ?? (await askTile("Click the tile of the first corner"));
  const area = { x: to[0], y: to[1], w: record.area.w, h: record.area.h };
  const shift = shiftTo(record, to);
  const outer = new Set(record.room === room.id ? (record.outside ?? []).map(({ id }) => id) : []);
  // Only what was counted here is picked up later on. A variable box stays, or its variable would go too.
  const going = new Set([...compare(record.floor.map((item) => moved(modern(item), shift)), area).left.values()].filter(({ id, name }) => !outer.has(id) && kindOf(name) !== "variable").map(({ id }) => id));
  await agree(`Update this part of ${roomName()}? ${going.size ? `${count(going.size)} that is not in the copy is picked up.` : "Nothing is picked up."}`, "Update");
  still();
  const all = { ...options, moves: true, quiet: true };
  // What switched the wired off before a stop also switches it on again.
  const progress = { ...progressOf(record, all), ...(disabler && { disabler }), ...(switched && { switched }) };
  return run(`Updating ${record.title}`, STEPS, (step) =>
    paste(record, to, all, step, bound(progress), async (builder) => {
      await builder.wiredOff();
      const { left, pairs } = compare(builder.record.floor, area);
      for (const [old, now] of pairs) builder.link(old, now);
      await reuse(builder);
      for (const id of builder.ids.values()) left.delete(id);
      for (const { id, name, ...spot } of [...left.values()].filter(({ name }) => kindOf(name) === "variable")) problem(titleOf(name), "Is not in the copy. It stays, because its variable would go too", where(spot));
      await pickUp([...left.keys()].filter((id) => going.has(id)));
    }),
  );
}
async function off(step, spot) {
  const placer = new Placer();
  const standing = [...room.floor.values()].find(({ name }) => name === DISABLER);
  try {
    if (standing) {
      const turned = String(standing.state) !== "1" && (await setState(standing.id, 1));
      return { placer, id: turned && standing.id, on: async () => void (turned && (await setState(standing.id, 0))) };
    }
    const { id } = await placer.floor({ name: DISABLER, x: spot[0], y: spot[1], dir: 0 }, ["club", "own"]);
    if (id) await setState(id, 1);
    return { placer, id, on: async () => void (id && (await pickUp([id]))) };
  } catch (error) {
    placer.close();
    throw error;
  }
}
async function moveSection(area, tile, { backup = true } = {}) {
  const still = await here();
  const from = area ?? (await askArea());
  const to = tile ?? (await askTile("Click where the first corner goes"));
  await agree(`Move ${count([...room.floor.values()].filter(within(from)).length)} in ${roomName()}?`, "Move");
  still();
  return run("Moving", ["Backup", "Stacking tiles", "Furni", "Clean up"], async (step) => {
    stay();
    if (!rights()) throw new Error("You can not build here");
    const shift = [to[0] - from.x, to[1] - from.y, (heightAt(...to) ?? 0) - (heightAt(from.x, from.y) ?? 0)];
    const items = [...room.floor.values()].filter(within(from)).sort((a, b) => a.z - b.z).map((item) => moved(item, shift));
    if (items.flatMap(tilesOf).some(([x, y]) => heightAt(x, y) === null)) throw new Error("It does not fit there");
    if (backup) await backUp(step);
    const tiles = new Set(items.flatMap(tilesOf).map(([x, y]) => tileKey(x, y)));
    await stepAside();
    const { placer, id, on } = await off(step, empty(tiles));
    let carpet = new Set();
    try {
      carpet = await layCarpet(placer, tiles, 0);
      await step("Furni", items.length);
      for (const item of items) {
        if (!(await moveTo(item.id, item))) problem(titleOf(item.name), "Could not be moved", where(item));
        tick();
      }
      await step("Clean up", carpet.size);
    } catch (error) {
      if (carpet.size) problem("Stacking tiles", `${carpet.size} are still in the room`);
      if (id) problem("Wired", "Is still switched off");
      throw error;
    } finally {
      placer.close();
    }
    await pickUp(carpet, tick);
    await on();
  });
}
async function clearSection(area, { backup = true } = {}) {
  const still = await here();
  const from = area ?? (await askArea());
  const items = [...room.floor.values()].filter(within(from));
  if (!items.length) throw new Error("There is no furni there");
  await agree(`Pick up ${count(items.length)} in ${roomName()}?`, "Pick up");
  still();
  return run("Picking up", ["Backup", "Furni"], async (step) => {
    stay();
    if (!rights()) throw new Error("You can not build here");
    if (backup) await backUp(step);
    await step("Furni", items.length);
    for (const id of await pickUp(items.map(({ id }) => id), tick)) problem(titleOf(room.floor.get(id)?.name ?? ""), "Could not be picked up", where(room.floor.get(id) ?? {}));
  });
}

// Puts back what is gone from a room since it was copied, and what its wired had. Nothing is picked up.
async function putBack(record, options = {}) {
  const still = await here();
  if (record.part || record.room !== room.id || record.hotel !== hotel()) throw new Error("This is not the room of that copy");
  const standing = new Map(room.floor);
  const pairs = [];
  const claim = (item, found) => {
    if (!found) return false;
    standing.delete(found.id);
    pairs.push([item.id, found.id]);
    return true;
  };
  const named = (item, found) => found && [item.name, modern(item).name].includes(found.name);
  const rest = record.floor.filter((item) => !claim(item, named(item, standing.get(item.id)) && standing.get(item.id)));
  const gone = rest.filter((item) => !claim(item, [...standing.values()].find((found) => named(item, found) && same(found, item))));
  const walls = record.wall.filter(({ id }) => !room.wall.has(id));
  await agree(`Put ${count(gone.length + walls.length)} back in ${roomName()}? The wired gets what it had in the copy of ${new Date(record.at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.`, "Put back");
  still();
  const progress = progressOf(record, { ...options, back: true, moves: true, wired: true, walls: true, bots: false, missing: "block", where: "here" });
  progress.ids = [...pairs, ...record.wall.filter(({ id }) => room.wall.has(id)).map(({ id }) => [-id, -id])];
  progress.saved = (record.wired?.boxes ?? []).filter(({ id, kind }) => kind === "variable" && pairs.some(([old]) => old === id)).map(({ id }) => id);
  return run(`Putting back ${record.title}`, STEPS, (step) => back(record, progress, step));
}
async function back(record, progress, step) {
  await begin(progress, step);
  if (progress.options.backup) await backUp(step);
  await stepAside();
  await put(record, progress, progress.options, step, { spot: empty(new Set(record.floor.flatMap(tilesOf).map(([x, y]) => tileKey(x, y)))) });
  progress.done = true;
  await store.put("builds", progress);
}

async function goOn(progress) {
  const record = await store.get("records", progress.record);
  if (!record) throw new Error("That copy is gone");
  // Going on with an update picks furni up, so it counts what is there now and asks again.
  if (record.part && progress.options.quiet) {
    if (room.id !== progress.room) await enter(progress.room);
    await updateSection(record, progress.options, progress.tile, progress);
    return store.drop("builds", progress.id);
  }
  return run(`Building ${record.title}`, STEPS, (step) => (progress.options.back ? back(record, progress, step) : record.part ? paste(record, progress.tile, progress.options, step, progress) : workRoom(record, progress, progress.options, step)));
}

Object.assign(ext.parts, { asking, askItem, cancelTile: () => click(null), takeSection, pasteSection, updateSection, moveSection, clearSection, putBack, goOn });
