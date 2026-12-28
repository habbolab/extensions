const ext = oc.extension();
const { View, xml, INK, work, stop, roomId, roomName, onVisit } = ext.parts;
const { many, plants, stateOf, known, left, lasts, treat, askTimes, compost, compostable, setBreeding, switchable, bag, readSeeds, tileKey, floorPlan, plant, mayPlant } = ext.parts;
const { action, field, label, well, picture, node } = xml;

const LIST = 170;
const BIGGEST = 16;
const TOOLS = [["treat", "Treat all"], ["ask", "Ask times"], ["allow", "Allow breeding"], ["deny", "Stop breeding"], ["compost", "Compost dead"]];
const KINDS = [["", "All plants"], ["mine", "Yours"], ["growing", "Growing"], ["grown", "Fully grown"], ["breeds", "Can breed"], ["dead", "Dead"]];
const COLORS = { free: [214, 232, 205], taken: [176, 176, 168], chosen: [63, 155, 76], line: [255, 255, 255] };

const state = ext.state({ find: "", kind: "", chosen: 0, seed: 0, tiles: [] });

const matches = { mine: ({ mine }) => mine, growing: (each) => !each.dead && !each.grown, grown: (each) => !each.dead && each.grown, breeds: ({ breeds }) => breeds, dead: ({ dead }) => dead };
const listed = () => plants().filter((each) => (matches[state.kind]?.(each) ?? true) && `${each.name} ${each.owner}`.toLowerCase().includes(state.find));
const breeding = ({ breeds, open }) => (breeds ? (open ? "Allowed" : "Not allowed") : "");
const timeOf = ({ dead, info }) => (dead || !info ? "" : lasts(left(info, "water")));

const busyCard = () => work.busy && { title: work.title, from: roomName(), status: work.total ? `${work.done} of ${work.total}` : "", counts: work.note, line: work.problems.at(-1)?.why ?? "", buttons: [null, ["Stop", stop]] };
const report = () => (work.note ? `${work.title}: ${work.problems.length ? `${work.problems.length} not done, ${work.problems.at(-1).why.toLowerCase()}` : work.note.toLowerCase()}` : "");

// The client draws a plant from its figure. Some pictures come a moment later.
const pictures = new Map();
const pictureOf = ({ figure, level, grown }) => {
  const key = `${figure} ${grown ? "" : level}`;
  if (!pictures.has(key)) {
    pictures.set(key, null);
    const { typeId, paletteId, color, customParts } = new (oc.class("PetFigureData"))(figure);
    const listener = { imageReady: (id, bitmap) => bitmap && (pictures.set(key, bitmap), view.render()), imageFailed: () => {} };
    const image = ext.game.engine.getPetImage(typeId, paletteId, color, new (oc.class("Vector3d"))(90, 0, 0), 64, listener, true, 0, customParts, grown ? "std" : `grw${level}`);
    if (image?.data && !pictures.get(key)) pictures.set(key, image.data);
  }
  return pictures.get(key);
};
const painted = new WeakMap();
const paint = (name, bitmap) => {
  const frame = view.find(name);
  frame.visible = Boolean(bitmap);
  // The client throws a picture away when another takes its place, and this one is kept for later.
  if (bitmap && painted.get(frame) !== bitmap) frame.bitmap = bitmap.clone();
  if (bitmap) painted.set(frame, bitmap);
};

const plantCard = (each) => ({
  title: each.name,
  from: [each.owner && `Of ${each.owner}`, `level ${each.level}`, each.rarity > 0 && `rarity ${each.rarity}`].filter(Boolean).join(", "),
  status: [stateOf(each), each.breeds && (each.open ? "others may breed with it" : "can breed")].filter(Boolean).join(", "),
  tone: each.dead ? INK.red : INK.green,
  counts: each.info && !each.dead ? [`Lasts another ${lasts(left(each.info, "water"))}`, left(each.info, "growing") && `grown in ${lasts(left(each.info, "growing"))}`].filter(Boolean).join(", ") : "",
  line: report(),
  buttons: [
    each.dead ? compostable(each) && ["Compost", () => compost([each])] : ["Treat", () => treat([each])],
    !each.dead && ["Ask time", () => askTimes([each])],
    each.mine && each.breeds && [each.open ? "Stop breeding" : "Breeding", () => setBreeding(!each.open, [each])],
  ].filter(Boolean),
});
const summary = () => {
  const all = plants();
  const [dead, grown] = [all.filter(matches.dead).length, all.filter(matches.grown).length];
  return all.length ? [many(all.length, "monster plant"), grown && `${grown} fully grown`, dead && `${dead} dead`].filter(Boolean).join(", ") : "No monster plants";
};

const plantsPage = {
  xml: (w, h) => {
    const across = w < 540 ? 3 : TOOLS.length;
    const wide = Math.floor((w + 6) / across) - 6;
    const top = h - 32 * Math.ceil(TOOLS.length / across);
    return xml.about(0, 0, w, "plant") +
      field(0, 138, w - 140, "find", "Search") + xml.menu(w - 132, 138, 132, "kind") +
      xml.table(0, LIST, w, top - LIST - 6, "plants") +
      TOOLS.map(([name, caption], at) => action((at % across) * (wide + 6), top + 32 * Math.floor(at / across) + 2, wide, `all_${name}`, caption, name === "treat" ? "green" : "")).join("");
  },
  setUp(view) {
    view.typed("find", (text) => (state.find = text.toLowerCase()));
    view.menu("kind", KINDS, state.ref("kind"));
    view.table("plants", [
      ["Plant", ({ name }) => name, 0.21],
      ["Owner", ({ owner }) => owner, 0.16],
      ["Level", ({ level }) => level, 0.12],
      ["State", stateOf, 0.16],
      ["Breeding", breeding, 0.17],
      ["Time left", timeOf, 0.18],
    ], ({ id }) => id, ({ id }) => (state.chosen = id));
    const all = {
      treat: [() => plants().some(({ dead }) => !dead), treat, "No plants to treat"],
      ask: [() => plants().length, askTimes, "No plants here"],
      allow: [() => plants().some(switchable(true)), () => setBreeding(true), "None of your plants can be allowed"],
      deny: [() => plants().some(switchable(false)), () => setBreeding(false), "None of your plants is allowed"],
      compost: [() => plants().some(compostable), compost, "No dead plants of yours in a room of yours"],
    };
    for (const [name, [some, run, none]] of Object.entries(all)) view.onClick(`all_${name}`, () => !work.busy && (some() ? run() : ext.ui.toast(none)));
  },
  draw(view) {
    const rows = listed();
    const chosen = rows.find(({ id }) => id === state.chosen) ?? rows[0];
    view.card("plant", busyCard() || (chosen ? plantCard(chosen) : { title: roomId() ? "No plants" : "No room", from: roomId() ? roomName() : "", line: report() }));
    paint("plant_picture", chosen && pictureOf(chosen));
    view.tables.plants.show(rows, chosen);
  },
};

const seedNow = () => bag.seeds.find(({ type }) => type === state.seed) ?? bag.seeds[0];
let area = [0, 0];
const plan = { drawn: "", size: 0, x: 0, y: 0, floor: null };
// The floor from above, one square for each tile.
const drawPlan = (view) => {
  const floor = floorPlan();
  const chosen = new Set(state.tiles.map(([x, y]) => tileKey(x, y)));
  const key = JSON.stringify([floor.left, floor.top, floor.width, floor.height, floor.tiles.size, [...floor.taken], [...chosen]]);
  plan.floor = floor;
  if (key === plan.drawn) return;
  plan.drawn = key;
  const frame = view.find("floor");
  frame.visible = floor.tiles.size > 0;
  if (!floor.tiles.size) return;
  const size = Math.max(2, Math.min(BIGGEST, Math.floor(area[0] / floor.width), Math.floor(area[1] / floor.height)));
  const [width, height] = [floor.width * size, floor.height * size];
  Object.assign(plan, { size, x: Math.floor((area[0] - width) / 2), y: Math.floor((area[1] - height) / 2) });
  const bytes = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < width * height; at++) {
    const [x, y] = [at % width, Math.floor(at / width)];
    const tile = tileKey(floor.left + Math.floor(x / size), floor.top + Math.floor(y / size));
    if (!floor.tiles.has(tile)) continue;
    const edge = size > 3 && (x % size === size - 1 || y % size === size - 1);
    bytes.set([...COLORS[edge ? "line" : chosen.has(tile) ? "chosen" : floor.taken.has(tile) ? "taken" : "free"], 255], at * 4);
  }
  frame.bitmap = oc.class("BitmapData").fromRgbaBytes(width, height, bytes);
};
let brush = null;
const paintTile = ({ localX, localY }, begin) => {
  if (!plan.size || work.busy) return;
  const { floor, size } = plan;
  const [x, y] = [floor.left + Math.floor((localX - plan.x) / size), floor.top + Math.floor((localY - plan.y) / size)];
  const key = tileKey(x, y);
  if (!floor.tiles.has(key) || floor.taken.has(key)) return;
  const on = state.tiles.some((tile) => tileKey(...tile) === key);
  if (begin) brush = !on;
  if (brush === null || brush === on) return;
  state.tiles = brush ? [...state.tiles, [x, y]] : state.tiles.filter((tile) => tileKey(...tile) !== key);
};
const seedsPage = {
  xml: (w, h) => {
    area = [w - 10, h - LIST - 10];
    return xml.about(0, 0, w, "seed") +
      xml.menu(0, 138, Math.min(240, w - 190), "seeds") + label(Math.min(240, w - 190) + 12, 141, 100, 17, "", "tiles", { tint: INK.small }) + action(w - 72, 138, 72, "clear", "Clear") +
      well(0, LIST, w, h - LIST, "floor_well", picture(5, 5, ...area, "floor") + node("region", { x: 5, y: 5, width: area[0], height: area[1], params: 17, style: 0, name: "floor_hit", treshold: 0 }));
  },
  setUp(view) {
    plan.drawn = "";
    view.menu("seeds", () => (bag.seeds.length ? bag.seeds.map(({ type, name, own }) => [type, `${own.length} x ${name}`]) : [[0, bag.read ? "No seeds" : "Reading"]]), { get: () => seedNow()?.type ?? 0, set: (type) => (state.seed = type) });
    view.onClick("clear", () => (state.tiles = []));
    const events = oc.class("WindowMouseEvent");
    const hit = view.find("floor_hit");
    hit.addEventListener(events.DOWN, ext.guard((event) => paintTile(event, true), "choosing a tile"));
    hit.addEventListener(events.MOVE, ext.guard((event) => paintTile(event), "choosing a tile"));
    for (const end of [events.UP, events.UP_OUTSIDE, events.OUT]) hit.addEventListener(end, () => (brush = null));
  },
  draw(view) {
    const seed = seedNow();
    const have = seed?.own.length ?? 0;
    const wanted = state.tiles.length;
    const ready = wanted > 0 && wanted <= have && mayPlant();
    view.card("seed", busyCard() || {
      title: seed?.name ?? (bag.read ? "No seeds" : "Reading your inventory"),
      from: seed ? `${have} in your inventory` : "",
      status: !roomId() ? "No room" : !mayPlant() ? "You can not plant here" : wanted ? `${many(wanted, "tile")} chosen` : "No tiles chosen",
      tone: ready ? INK.green : wanted > have || !mayPlant() ? INK.red : INK.soft,
      line: report(),
      buttons: ready ? [["Plant", sow]] : [],
    });
    paint("seed_picture", seed && seedPicture(seed.type));
    drawPlan(view);
    const free = [...plan.floor.tiles].filter((key) => !plan.floor.taken.has(key)).length;
    view.write("tiles", roomId() ? `${many(free, "free tile")}` : "");
  },
};
const seedPicture = (type) => {
  const key = `seed ${type}`;
  if (!pictures.has(key)) {
    pictures.set(key, null);
    const image = ext.game.engine.getFurnitureImage(type, new (oc.class("Vector3d"))(90, 0, 0), 64, { imageReady: (id, bitmap) => bitmap && (pictures.set(key, bitmap), view.render()), imageFailed: () => {} });
    if (image?.data && !pictures.get(key)) pictures.set(key, image.data);
  }
  return pictures.get(key);
};
async function sow() {
  await plant(seedNow(), state.tiles);
  const { taken } = floorPlan();
  state.tiles = state.tiles.filter((tile) => !taken.has(tileKey(...tile)));
}

const view = new View({
  id: "plant_care",
  title: "Plant care",
  sections: [["plants", "Plants"], ["seeds", "Seeds"]],
  pages: { plants: plantsPage, seeds: seedsPage },
  head: () => ["Plant care", work.busy ? `${work.title}, ${work.done} of ${work.total}` : roomId() ? `${summary()} in ${roomName()}` : "No room"],
  watch: [ext.game, state, known, bag, work, { watch: onVisit }],
  command: ":plants",
});
ext.parts.view = view;
view.state.watch(() => view.state.page === "seeds" && !bag.read && readSeeds());
onVisit((named) => named || (state.tiles = []));
// Times run on, and plants grow without a word to the room.
ext.setInterval(() => view.render(), 2000);
