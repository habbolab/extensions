const ext = oc.extension();
const { open, onArrival, newPlan, setTiles, tileCount, heightOf, floorUnder, restOn, nextId, planOf, history, tilesOf } = ext.parts;

const state = ext.state({ tool: "select", picked: 0, held: null, height: 0, zoom: 0, mode: "add" });
const pan = { x: 0, y: 0 };
const saved = ext.list("plans", { persist: true, max: 50 });
const past = history();
let plan = ext.storage.get("draft") ?? newPlan(10, 10);
let world = null;
let shape = "";
let dirty = true;
let middle = null;

const centre = () => Object.assign(pan, { x: 0, y: 0 });
// Where the camera looks: the middle of the floor as it was when the plan was opened.
function aim() {
  const xs = [];
  const ys = [];
  plan.map.forEach((row, y) => [...row].forEach((tile, x) => tile !== "x" && xs.push(x) && ys.push(y)));
  middle = xs.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 } : { x: 8, y: 8 };
  centre();
}
aim();

const refresh = () => {
  dirty = true;
  state.changed = Date.now();
};
onArrival(refresh);
const store = () => ext.storage.set("draft", plan);
// Every change goes through here, so that it is kept and can be taken back.
function change(changes) {
  past.keep(plan);
  plan = { ...plan, ...changes };
  store();
  refresh();
}
function replace(next, keep = true) {
  if (keep) past.keep(plan);
  plan = next;
  Object.assign(state, { picked: 0, held: null, tool: state.tool === "place" || state.tool === "move" ? "select" : state.tool });
  store();
  aim();
  shut();
  refresh();
}
function undo() {
  const before = past.back();
  if (!before) return;
  plan = before;
  state.picked = 0;
  release();
  store();
  refresh();
}

function shut() {
  // The window lets go of the picture before the room it is drawn from goes.
  world?.picture.parent?.removeChild(world.picture);
  world?.dispose();
  world = null;
  shape = "";
}
// Gives the room of the plan, drawn again when its floor changed.
function room() {
  const wanted = `${plan.map.join()} ${plan.door.x} ${plan.door.y}`;
  if (wanted !== shape) {
    shut();
    if (!tileCount(plan.map)) return null;
    world = open(plan, middle);
    if (world) shape = wanted;
    dirty = true;
  }
  if (world && dirty) {
    world.look(plan);
    world.show(plan.items, state.picked, state.held);
    dirty = false;
  }
  return world;
}

const picked = () => plan.items.find((item) => item.id === state.picked);
const sizeOf = (item) => world?.sizeOf(item) ?? 0;
const put = (item, changes) => change({ items: plan.items.map((each) => (each === item ? { ...each, ...changes } : each)) });

function release() {
  if (!state.held) return;
  state.held = null;
  state.tool = "select";
  refresh();
}
function hold({ name, wall, poster }) {
  state.picked = 0;
  state.held = { name, wall, dir: 2, state: poster ?? 0 };
  state.tool = "place";
  refresh();
}
function move() {
  const item = picked();
  if (!item) return;
  state.held = { ...item, from: item.id };
  state.tool = "move";
  refresh();
}
// The pointer is at a point of the view: what is held goes there. Says whether it can stay there.
function hover(x, y) {
  const { held } = state;
  const view = room();
  if (!held || !view) return false;
  if (held.wall) {
    const at = view.wallSpot(x, y);
    if (!at) return false;
    held.at = at;
  } else {
    const tile = view.tileAt(x, y);
    if (!tile) return false;
    const directions = view.directionsOf({ id: "held" });
    const dir = directions.includes(held.dir) ? held.dir : directions[0];
    const spot = { ...held, ...tile, dir };
    const z = restOn({ map: plan.map, items: plan.items.filter((item) => item.id !== held.from) }, spot, sizeOf);
    if (z === null) return false;
    Object.assign(held, spot, { z });
  }
  refresh();
  return true;
}
function drop(x, y) {
  if (!hover(x, y)) return;
  const { from, id, ...item } = state.held;
  if (from) {
    put(plan.items.find((each) => each.id === from), item);
    Object.assign(state, { held: null, tool: "select", picked: from });
  } else change({ items: [...plan.items, { id: nextId(plan.items), ...item }] });
  refresh();
}
function pick(x, y) {
  state.picked = room()?.itemAt(x, y) ?? 0;
  refresh();
}
function turn() {
  const target = state.held ?? picked();
  if (!target || target.wall) return;
  const directions = room().directionsOf(state.held ? { id: "held" } : target);
  const dir = directions[(directions.indexOf(target.dir) + 1) % directions.length];
  if (floorUnder(plan.map, tilesOf({ ...target, dir })) === null && target.x !== undefined) return;
  if (state.held) state.held = { ...target, dir };
  else put(target, { dir });
  refresh();
}
function raise(by) {
  const item = picked();
  if (item && !item.wall) put(item, { z: Math.round(Math.max(0, Math.min(64, item.z + by)) * 100) / 100 });
}
function remove() {
  const item = picked();
  if (!item) return;
  change({ items: plan.items.filter((each) => each !== item) });
  state.picked = 0;
}
// The next state of a furni that has more than one, and back to the first after the last.
function use() {
  const item = picked();
  if (item && item.name !== "poster") put(item, { state: world?.hasState(item, item.state + 1) ? item.state + 1 : 0 });
}

// Floor tools work on the rectangle between two tiles.
const floorTile = (x, y) => {
  const view = room();
  if (!view) return { x: 8, y: 8 };
  return view.tileAt(x, y) ?? view.tileOnPlane(x, y, state.height);
};
function paintFloor(from, to) {
  if (!from || !to) return;
  if (state.mode === "door") {
    const z = heightOf(plan.map, to.x, to.y);
    if (z !== null) change({ door: { x: to.x, y: to.y, dir: 2 } });
    return;
  }
  const map = setTiles(plan.map, from, to, state.mode === "add" ? state.height : null);
  if (!tileCount(map)) return;
  // Furni without floor under it goes, the rest stands on the floor again when that went up.
  const items = plan.items.flatMap((item) => {
    if (item.wall) return [item];
    const floor = floorUnder(map, tilesOf(item));
    return floor === null ? [] : [{ ...item, z: Math.max(item.z, floor) }];
  });
  change({ map, items });
}

ext.own(shut);
Object.assign(ext.parts, {
  editor: state, pan, saved, past, planNow: () => plan, room, shut, centre, replace, change, undo,
  hold, release, move, hover, drop, pick, picked, turn, raise, remove, use, floorTile, paintFloor, openFile: (file) => replace(planOf(file)),
});
