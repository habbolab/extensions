const ext = oc.extension();
const { roomId, onVisit, stateAt, record, keep, shrink } = ext.parts;

const FLOOR = 10;
const WALL = 20;
const SCANS = 3;
const DATA_CHARS = 32;

const recorded = ext.state({ at: 0, ready: false });
// The room you are in: { id, key, history, items }, `items` being the room as the history ends.
let here = null;
// Which of the two lists of furni the hotel has sent for this visit.
const arrived = new Set(ext.game.room ? ["Objects", "Items"] : []);
const carried = new Set();
let scans = ext.game.room ? SCANS : 0;

const round = (number) => Math.round(number * 100) / 100;
const itemOf = (object, wall) => {
  const model = object.getModel();
  const type = model.getNumber("furniture_type_id");
  const { x, y, z } = object.getLocation();
  const data = wall ? String(model.getString("furniture_data") ?? "").slice(0, DATA_CHARS) : "";
  return Number.isFinite(type) ? [type, round(x), round(y), round(z), Math.round(object.getDirection().x), object.getState(0), data] : null;
};
// The furni of the room, or null while the client is still putting it there.
function readRoom() {
  const { engine, room } = ext.game;
  const id = roomId();
  if (!room || arrived.size < 2 || engine.activeRoomId !== id) return null;
  const pending = engine.getRoomInstanceData(id);
  if (pending._pendingFurnitureData.length || pending._pendingWallItemData.length) return null;
  const items = {};
  for (const [category, sign] of [[FLOOR, 1], [WALL, -1]])
    for (const object of engine.getRoomObjects(id, category)) {
      const item = itemOf(object, category === WALL);
      if (item) items[sign * object.getId()] = item;
    }
  return items;
}

const keyOf = (id) => `room:${oc.session?.server ?? ""}:${id}`;
const save = ({ key, history }) => {
  const { kept, gone } = keep(ext.storage.get("rooms", []), key, shrink(history));
  for (const room of gone) ext.storage.remove(room.key);
  if (kept[0]?.key === key) ext.storage.set(key, history);
  ext.storage.set("rooms", kept);
};

function scan() {
  if (!scans) return;
  const items = readRoom();
  if (!items) return;
  scans--;
  const id = roomId();
  let changed = false;
  if (here?.id !== id) {
    const key = keyOf(id);
    const history = ext.storage.get(key, null) ?? { base: { ...items }, events: [], from: Date.now() };
    here = { id, key, history, items: stateAt(history, history.events.length) };
    recorded.ready = true;
    changed = true;
  }
  if (record(here.history, here.items, items, Date.now(), carried)) changed = true;
  if (!scans) carried.clear();
  if (!changed) return;
  // A room nobody built in takes no space.
  if (here.history.events.length) save(here);
  recorded.at++;
}
const look = () => (scans = SCANS);
function leave() {
  here = null;
  arrived.clear();
  carried.clear();
  recorded.ready = false;
  recorded.at++;
}
function forget() {
  if (!here) return;
  ext.storage.remove(here.key);
  ext.storage.set("rooms", ext.storage.get("rooms", []).filter(({ key }) => key !== here.key));
  here = null;
  look();
}

onVisit((named) => !named && leave());
ext.packets.intercept("out", "Quit", leave);
ext.on("disconnect", leave);
ext.packets.intercept("in", ["Objects", "Items"], ({ name }) => {
  arrived.add(name);
  look();
});
ext.packets.intercept("in", "SlideObjectBundle", ({ values }) => {
  for (const slide of values.objectList ?? []) if (slide) carried.add(slide.id);
});
ext.packets.intercept("in", "WiredMovements", ({ values }) => {
  for (const move of values.furniMoves ?? []) carried.add(move.furniId);
});
ext.game.watch(look);
ext.setInterval(scan, 1000);

ext.parts = { ...ext.parts, FLOOR, WALL, recorded, readRoom, forget, scan, current: () => here };
