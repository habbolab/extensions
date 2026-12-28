const ext = oc.extension();
const { ghostly, stackHeights, tilesOf, roomId, roomName, onVisit, work, nameOf, readInventory } = ext.parts;
const FAINT = 0.75;
const HELD = 0.45;
const MOST_SAVED = 100;

// The plan that is being made: [{ id, name, wall, x, y, dir }] on the floor, { id, name, wall, at } on a wall.
const draft = ext.list("draft", { persist: true, max: 1000 });
const saved = ext.list("plans", { persist: true, max: MOST_SAVED });
// room: the room the plan is shown in. held: what follows the pointer, from the catalog or out of the plan.
const state = ext.state({ room: 0, held: null, picked: 0, found: null });
const shown = new Map();
let carried = null;
let visit = 0;

const geometry = () => ext.game.engine.getLegacyGeometry(state.room);
const heights = () => ext.game.engine.getFurniStackingHeightMap(state.room);
const WALL = /^:w=(-?\d+),(-?\d+) l=(-?\d+),(-?\d+) ([lr])$/;
const onWall = (at) => {
  const [, wx, wy, lx, ly, side] = WALL.exec(at) ?? [];
  const location = side && geometry()?.getLocation(Number(wx), Number(wy), Number(lx), Number(ly), side);
  return location ? { location, degrees: geometry().getDirection(side) } : null;
};
const fits = (item) => {
  const map = heights();
  return Boolean(map) && tilesOf(item).every(([x, y]) => map.validateLocation(x, y, 1, 1, -1, -1, 0, 0, true));
};

// Puts every shown ghost where the plan says, the later ones on top of the earlier ones.
function settle() {
  if (!state.room) return;
  const floor = [...draft].filter((item) => !item.wall && shown.has(item.id));
  if (carried && !carried.item.wall && carried.item.x !== undefined) floor.push(carried.item);
  const objectOf = (item) => shown.get(item.id) ?? carried.object;
  for (const item of floor) {
    const allowed = ghostly.directions(objectOf(item));
    if (allowed.length && !allowed.includes(item.dir * 45)) item.dir = allowed[0] / 45;
  }
  const map = heights();
  const zs = stackHeights(floor.map((item) => ({ tiles: tilesOf(item), size: ghostly.tall(objectOf(item)) })), (x, y) => map.getTileHeight(x, y));
  floor.forEach((item, at) => ghostly.place(objectOf(item), { ...item, z: zs[at] }, item.dir * 45));
  for (const [id, object] of shown) ghostly.fade(object, id === state.picked ? 1 : FAINT);
}
ghostly.onArrival(settle);

function reveal(item) {
  const spot = item.wall ? onWall(item.at) : null;
  if (item.wall ? !spot : !fits(item)) return;
  const object = ghostly.make(state.room, item);
  if (!object) return;
  shown.set(item.id, object);
  if (spot) ghostly.place(object, spot.location, spot.degrees);
}
const conceal = (id) => {
  ghostly.remove(state.room, shown.get(id));
  shown.delete(id);
};
const release = () => {
  if (!state.held) return;
  ghostly.remove(state.room, carried?.object);
  carried = null;
  const { from } = state.held;
  state.held = null;
  if (from) reveal(from);
  settle();
};
function hide() {
  release();
  for (const id of [...shown.keys()]) conceal(id);
  state.room = 0;
}
function show() {
  if (!roomId()) throw new Error("Go into a room first");
  if (state.room !== roomId()) hide();
  state.room = roomId();
  for (const item of draft) if (!shown.has(item.id)) reveal(item);
  settle();
  return shown.size;
}
// Everything goes when the room does.
onVisit((named) => {
  if (named) return;
  visit++;
  hide();
  state.picked = 0;
});
ext.own(hide);

const editable = () => {
  if (work.busy) throw new Error(`${work.title} is still running`);
};
function hold({ name, wall }) {
  editable();
  release();
  show();
  state.picked = 0;
  state.held = { name, wall, dir: 2 };
}
function move(item) {
  editable();
  release();
  show();
  conceal(item.id);
  state.picked = item.id;
  state.held = { name: item.name, wall: item.wall, dir: item.dir ?? 2, from: item };
  settle();
}
// The pointer is over a tile or a wall: what is held goes there. Says whether it can stay there.
function hover(event) {
  const { held } = state;
  if (!held) return false;
  const wallward = event.wallLocation !== undefined;
  if (held.wall !== wallward) return false;
  if (!carried) {
    const item = { name: held.name, wall: held.wall, dir: held.dir };
    const object = ghostly.make(state.room, item);
    if (!object) return false;
    ghostly.fade(object, HELD);
    carried = { item, object };
  }
  const { item, object } = carried;
  if (held.wall) {
    const handler = ext.game.engine._roomObjectEventHandler;
    const location = handler.validateWallItemLocation(object, event.wallLocation, event.wallWidth, event.wallHeight, event.x, event.y, {});
    if (!location) return false;
    ghostly.place(object, location, event.direction);
    item.at = geometry().getOldLocationString(location, event.direction);
    return Boolean(item.at);
  }
  const before = { x: item.x, y: item.y };
  Object.assign(item, { x: event.tileXAsInt, y: event.tileYAsInt });
  if (!fits(item)) {
    Object.assign(item, before);
    return false;
  }
  settle();
  return true;
}
function drop(event) {
  if (!hover(event)) return;
  const { from } = state.held;
  const { item } = carried;
  const id = from?.id ?? Math.max(0, ...draft.map((each) => each.id)) + 1;
  const entry = item.wall ? { id, name: item.name, wall: true, at: item.at } : { id, name: item.name, wall: false, x: item.x, y: item.y, dir: item.dir };
  if (from) draft.remove((each) => each.id === id);
  draft.push(entry);
  ghostly.remove(state.room, carried.object);
  carried = null;
  reveal(entry);
  if (from) state.held = null;
  settle();
}
const nextDirection = (object) => ext.game.engine._roomObjectEventHandler.getValidRoomObjectDirection(object, true) / 45;
// Turns what is held, or the picked furni of the plan.
function rotate() {
  editable();
  if (state.held) {
    if (!carried || state.held.wall) return;
    ghostly.place(carried.object, carried.object.getLocation(), carried.item.dir * 45);
    carried.item.dir = nextDirection(carried.object);
    state.held = { ...state.held, dir: carried.item.dir };
    return settle();
  }
  const item = draft.find((each) => each.id === state.picked);
  if (!item || item.wall || !shown.has(item.id)) return;
  const turned = { ...item, dir: nextDirection(shown.get(item.id)) };
  if (!fits(turned)) return;
  draft.update(item, { dir: turned.dir });
  settle();
}
function remove(id) {
  editable();
  release();
  conceal(id);
  draft.remove((item) => item.id === id);
  state.picked = 0;
  settle();
}
function pick(id) {
  state.picked = id;
  settle();
}
function clear() {
  editable();
  hide();
  draft.clear();
  state.picked = 0;
}
const idOf = (object) => [...shown].find(([, each]) => each === object)?.[0];

function save(name) {
  if (!name.trim() || !draft.length) return false;
  const plan = { name: name.trim().slice(0, 40), room: roomId() ? roomName() : "", time: Date.now(), items: draft.map((item) => ({ ...item })) };
  saved.remove((each) => each.name.toLowerCase() === plan.name.toLowerCase());
  saved.push(plan);
  return true;
}
function load(plan) {
  clear();
  draft.push(...plan.items.map((item) => ({ ...item })));
  if (roomId()) show();
}
// A furni that is in the room for real is no longer part of the plan.
const built = (item) => {
  conceal(item.id);
  draft.remove((each) => each.id === item.id);
  settle();
};

// Your own furni that is not in a room, by kind: { "f chair*3": [ids] }. null until it was read.
const stock = ext.state({ items: null });
async function readStock() {
  const items = {};
  for (const { id, type, wall } of await readInventory()) (items[`${wall ? "w" : "f"} ${nameOf(type, wall)}`] ??= []).push(id);
  return (stock.items = items);
}

ext.parts = { ...ext.parts, draft, saved, planState: state, stock, readStock, show, hide, hold, move, release, unseen: conceal, hover, drop, rotate, remove, pickPlanned: pick, clear, idOf, save, load, built, visitNow: () => visit };
