const ext = oc.extension();
const { room, watchRoom, rights, stop, work } = ext.parts;

const MOST = 200;
const LATE = 5000;

// done: what can be undone, the newest last. undone: what can be redone, the next one last.
const history = ext.state({ room: 0, done: [], undone: [] });
// What you sent and the hotel has not answered yet.
let waiting = [];
let key = 0;

const spotOf = (wall, id) => {
  const item = (wall ? room.wall : room.floor).get(id);
  if (!item) return null;
  const { name, x, y, z, dir, map, at, state } = item;
  return wall ? { name, at, state } : { name, x, y, z, dir, map };
};
const sameSpot = (a, b, wall, height = false) => (wall ? a.at === b.at : a.x === b.x && a.y === b.y && a.dir === b.dir && (!height || Math.abs(a.z - b.z) < 0.02));
const kindOf = ({ kind, wall, before, after }) => {
  if (!before) return "Placed";
  if (!after) return "Picked up";
  if (kind === "height") return "Height";
  return !wall && before.x === after.x && before.y === after.y ? "Turned" : "Moved";
};

const clear = () => {
  waiting = [];
  Object.assign(history, { done: [], undone: [] });
};

// Sent by the client when you build. What is sent while a step is undone or redone is not a new step.
function sent(kind, wall, id, fits = () => true) {
  if (work.busy || !room.complete || !rights()) return;
  waiting.push({ kind, wall, id, fits, until: Date.now() + LATE });
}
const out = (name, read) => ext.packets.intercept("out", name, ({ args }) => read(...args));
out("MoveObject", (id, x, y, dir) => sent("move", false, id, (to) => to.x === x && to.y === y && to.dir === dir));
out("MoveWallItem", (id) => sent("move", true, id));
out("SetCustomStackingHeight", (id, height) => sent("height", false, id, (to) => height < 0 || Math.round(to.z * 100) === height));
out("SetAdjacentCustomStackingHeight", (id) => sent("height", false, id));
out("PickupObject", (category, id) => sent("pickup", category === 1, id));
out("PlaceObject", (text) => {
  const [id, x, y] = String(text).split(" ");
  const wall = x.startsWith(":");
  // A floor furni is known by its tile, as for the ones of the hotel below.
  sent("place", wall, wall ? Math.abs(Number(id)) : 0, wall ? undefined : (to) => to.x === Number(x) && to.y === Number(y));
});
// The hotel gives these an id of its own.
out("BuildersClubPlaceRoomItem", (page, offer, extra, x, y) => sent("place", false, 0, (to) => to.x === x && to.y === y));
out("BuildersClubPlaceWallItem", () => sent("place", true, 0));

function answered(wall, id, before, after) {
  const now = Date.now();
  waiting = waiting.filter(({ until }) => until > now);
  const at = waiting.findIndex((each) => {
    if (each.wall !== wall || (each.id && each.id !== id)) return false;
    if (!before) return each.kind === "place" && each.fits(after);
    if (!after) return each.kind === "pickup";
    return (each.kind === "move" || each.kind === "height") && each.fits(after) && !sameSpot(before, after, wall, true);
  });
  if (at < 0) return;
  const [{ kind }] = waiting.splice(at, 1);
  const step = { key: ++key, kind, wall, id, name: (after ?? before).name, before, after };
  Object.assign(history, { room: room.id, done: [...history.done, step].slice(-MOST), undone: [] });
}

// An intercept runs before the message is read, so it still sees the furni as it was.
// The listener runs after the one of room.js, so it sees it as it is now.
let held = null;
const hear = (name, wall, idOf) => {
  ext.packets.intercept("in", name, ({ values }) => (held = spotOf(wall, Number(idOf(values)))));
  ext.own(oc.onMessage(name, ext.guard((parser) => {
    const id = Number(idOf(parser));
    const [before, after] = [held, spotOf(wall, id)];
    held = null;
    if (before || after) answered(wall, id, before, after);
  }, `recording ${name}`)));
};
for (const name of ["ObjectAdd", "ObjectUpdate"]) hear(name, false, ({ data }) => data.id);
for (const name of ["ItemAdd", "ItemUpdate"]) hear(name, true, ({ data }) => data.id);
hear("ObjectRemove", false, ({ id }) => id);
hear("ItemRemove", true, ({ itemId }) => itemId);

// Steps are of one room. Going into another one stops what runs and starts over.
watchRoom((type) => {
  if (type !== "room" || !room.id || room.id === history.room) return;
  stop();
  clear();
  Object.assign(work, { failed: false, note: "", problems: [] });
  history.room = room.id;
});

ext.parts = { ...ext.parts, history, clear, spotOf, sameSpot, kindOf };
