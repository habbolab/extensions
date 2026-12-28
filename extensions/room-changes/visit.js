const ext = oc.extension();
const { rowOf, diffOf, summaryOf, readRoom, keepRoom, roomId, onVisit } = ext.parts;

const EVERY = 700;
// A room arrives in parts and is drawn a few furni at a time: it is read once it stands still.
const STILL = 3;
const PATIENCE = 60;
// Changed this often while you look, and it is not the room that changed.
const BUSY = 3;

const options = ext.state({ marks: true, tell: true }, { persist: true });
// What this visit found. status: "", "reading", "first", "done", "failed", "forgotten".
const visit = ext.state({ status: "", id: 0, since: 0, changes: [], version: 0 });

// The furni the hotel said is here, so that what only your screen has never counts.
const ids = [new Set(), new Set()];
const changedTimes = new Map();
let heard = [false, false];
let tries = 0;
let still = 0;
let last = "";
let items = [];

// What you leave behind is what is compared with next time, and when you left is when you visited.
const leave = () => {
  if (items.length && (visit.status === "done" || visit.status === "first")) keepRoom(visit.id, items);
};
const reset = () => {
  leave();
  ids.forEach((set) => set.clear());
  changedTimes.clear();
  heard = [false, false];
  [tries, still, last, items] = [0, 0, "", []];
  Object.assign(visit, { status: "", id: 0, since: 0, changes: [], version: visit.version + 1 });
};
onVisit((named) => !named && reset());

const listen = (name, run) => ext.own(oc.onMessage(name, ext.guard(run, `reading ${name}`)));
listen("Objects", (parser) => {
  for (let at = 0; at < parser.getObjectCount(); at++) ids[0].add(parser.getObject(at).id);
  heard[0] = true;
});
listen("Items", (parser) => {
  for (let at = 0; at < parser.getItemCount(); at++) ids[1].add(parser.getItem(at).id);
  heard[1] = true;
});
const touched = (wall, id) => changedTimes.set(`${wall} ${id}`, (changedTimes.get(`${wall} ${id}`) ?? 0) + 1);
ext.packets.intercept("in", "ObjectAdd", ({ values }) => ids[0].add(Number(values.data.id)));
ext.packets.intercept("in", "ItemAdd", ({ values }) => ids[1].add(Number(values.data.id)));
ext.packets.intercept("in", "ObjectRemove", ({ values }) => ids[0].delete(Number(values.id)));
ext.packets.intercept("in", "ItemRemove", ({ values }) => ids[1].delete(Number(values.itemId)));
ext.packets.intercept("in", "ObjectUpdate", ({ values }) => touched(0, Number(values.data.id)));
listen("ObjectDataUpdate", (parser) => touched(0, Number(parser.id)));
listen("SlideObjectBundle", (parser) => {
  for (const slide of parser.objectList ?? []) touched(0, Number(slide.id));
});

// The furni now, or null while some of it is not drawn yet.
function read() {
  const room = ext.game.room;
  const floor = room.furni.filter((item) => ids[0].has(item.id));
  const wall = room.wallItems.filter((item) => ids[1].has(item.id));
  if (floor.length < ids[0].size || wall.length < ids[1].size) return null;
  return [...floor, ...wall];
}
const rowsOf = (list) => list.map((item) => rowOf(item, (changedTimes.get(`${item.wall ? 1 : 0} ${item.id}`) ?? 0) >= BUSY));
const classOf = (row) => {
  const data = ext.game.engine?.sessionDataManager;
  return (row[2] ? data?.getWallItemData(row[1]) : data?.getFloorItemData(row[1]))?.className ?? "";
};

function compare(rows) {
  const before = readRoom(visit.id);
  if (!before) return (visit.status = "first");
  Object.assign(visit, { since: before.time, changes: diffOf(before.items, rows, classOf), status: "done", version: visit.version + 1 });
  if (options.tell && visit.changes.length) ext.ui.toast(`${summaryOf(visit.changes)} since your last visit`, { title: "Room changes" });
}

function step() {
  const id = roomId();
  if (!id || !ext.game.room || !heard[0] || !heard[1]) return;
  if (visit.id !== id) Object.assign(visit, { id, status: "reading" });
  if (visit.status === "failed") return;
  const list = read();
  if (visit.status === "reading") {
    const now = list ? JSON.stringify(rowsOf(list)) : "";
    still = now && now === last ? still + 1 : 0;
    last = now;
    if (still >= STILL || (now && ++tries >= PATIENCE)) {
      items = rowsOf(list);
      compare(items);
      keepRoom(id, items);
    } else if (!now && ++tries >= PATIENCE) visit.status = "failed";
  } else if (list && visit.status !== "forgotten") {
    const rows = rowsOf(list);
    if (JSON.stringify(rows) === JSON.stringify(items)) return;
    items = rows;
    keepRoom(id, items);
  }
}
ext.setInterval(ext.guard(step, "reading the room"), EVERY);
ext.listen(window, "pagehide", leave);

ext.parts = { ...ext.parts, options, visit, classOf };
