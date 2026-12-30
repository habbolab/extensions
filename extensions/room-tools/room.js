const ext = oc.extension();
const { ask, sleep, stayWhile, nameOf, work } = ext.parts;

// The room as the hotel describes it. The client's own copy shows furni halfway a move, and a bit higher than it is.
const names = new Map();
const room = { id: 0, floor: new Map(), wall: new Map(), map: "", door: null, look: {}, walls: {}, labels: new Map(), bots: [], complete: false, leaving: false };
const listeners = new Set();
const listen = (names, run) => {
  for (const name of [names].flat()) ext.own(oc.onMessage(name, ext.guard(run, `reading ${name}`)));
};
const tell = (type, item) => {
  for (const listener of listeners) listener(type, item);
};
const watch = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const round = (z) => Math.round(z * 100) / 100;
const mapOf = (stuff) => {
  const values = stuff?._data;
  return values?.getKeys ? Object.fromEntries(values.getKeys().map((key) => [key, String(values.getValue(key))])) : undefined;
};
const itemOf = (object) => ({
  id: object.id,
  type: object.type,
  name: nameOf(object.type),
  x: object.x,
  y: object.y,
  z: round(object.z),
  dir: Math.round(object.dir / 45) % 8,
  state: object.data?.getLegacyString?.() ?? "",
  map: mapOf(object.data),
  extra: object.extra,
  owner: object.ownerId,
});
const placeOf = ({ wallX, wallY, localX, localY, dir }) => `:w=${wallX},${wallY} l=${localX},${localY} ${dir}`;
const wallOf = (object) => ({ id: object.id, type: object.type, name: nameOf(object.type, true), at: placeOf(object), state: String(object.data ?? ""), owner: object.ownerId });

const add = (item) => {
  room.floor.set(item.id, item);
  tell("add", item);
};
const change = (id, changes) => {
  const item = room.floor.get(id);
  if (!item) return;
  Object.assign(item, changes);
  tell("change", item);
};
const remove = (id) => {
  const item = room.floor.get(id);
  room.floor.delete(id);
  if (item) tell("remove", item);
};

// From the moment another room is asked for, what is sent can arrive in either of them.
let given = null;
const leaving = () => {
  room.leaving = true;
  given?.();
  given = ext.setTimeout(() => (room.leaving = false), 8000);
};
ext.packets.intercept("out", "OpenFlatConnection", leaving);
ext.packets.intercept("in", ["RoomForward", "CloseConnection"], leaving);
listen("RoomReady", ({ roomId, roomType }) => {
  given?.();
  Object.assign(room, { leaving: false, id: roomId, model: roomType ?? room.model, map: "", door: null, look: {}, bots: [], complete: false });
  for (const map of [room.floor, room.wall, room.labels]) map.clear();
  tell("room");
});
listen("GetGuestRoomResult", ({ data }) => {
  if (!data?.flatId) return;
  names.set(data.flatId, data.roomName);
  if (data.flatId === room.id) tell("room");
});
const roomName = () => names.get(room.id) || `Room ${room.id}`;
listen("CloseConnection", () => {
  Object.assign(room, { id: 0, complete: false });
  tell("room");
});
listen("FloorHeightMap", ({ text, fixedWallsHeight }) => Object.assign(room, { map: text.replace(/\r$/, ""), wallHeight: fixedWallsHeight }));
listen("RoomEntryTile", ({ x, y, dir }) => (room.door = { x, y, dir }));
listen("RoomProperty", ({ floorType, wallType, landscapeType }) => {
  for (const [key, value] of Object.entries({ floor: floorType, wall: wallType, landscape: landscapeType })) if (value != null) room.look[key] = value;
});
listen("RoomVisualizationSettings", ({ wallsHidden, wallThicknessMultiplier, floorThicknessMultiplier }) => {
  const thickness = (times) => Math.round(Math.log2(times || 1));
  room.walls = { hidden: wallsHidden, wall: thickness(wallThicknessMultiplier), floor: thickness(floorThicknessMultiplier) };
});
// Wired that is made visible again comes the same way, in a room that is there already.
listen("Objects", (parser) => {
  for (let at = 0; at < parser.getObjectCount(); at++) {
    const item = itemOf(parser.getObject(at));
    room.floor.set(item.id, item);
  }
  room.complete = true;
  tell("room");
});
listen("ObjectAdd", ({ data }) => add(itemOf(data)));
listen("ObjectUpdate", ({ data }) => {
  const fresh = itemOf(data);
  if (room.floor.has(fresh.id)) change(fresh.id, fresh);
  else add(fresh);
});
listen("ObjectDataUpdate", ({ id, data }) => change(Number(id), { state: data?.getLegacyString?.() ?? "", map: mapOf(data) }));
listen("ObjectsDataUpdate", (parser) => {
  for (let at = 0; at < parser.objectCount; at++) {
    const { id, data } = parser.getObjectData(at);
    change(id, { state: data?.getLegacyString?.() ?? "", map: mapOf(data) });
  }
});
listen("ObjectRemove", ({ id }) => remove(Number(id)));
// An area that is hidden. While something is built they are only out of sight.
listen("ObjectRemoveMultiple", ({ ids }) => work.busy || ids.forEach(remove));
listen("SlideObjectBundle", ({ objectList }) => {
  for (const { id, target } of objectList) change(id, { x: target.x, y: target.y, z: round(target.z) });
});
listen("WiredMovements", ({ furniMoves }) => {
  for (const { furniId, target, rotation } of furniMoves) change(furniId, { x: target.x, y: target.y, z: round(target.z), dir: rotation });
});
listen("Items", (parser) => {
  room.wall.clear();
  for (let at = 0; at < parser.getItemCount(); at++) {
    const item = wallOf(parser.getItem(at));
    room.wall.set(item.id, item);
  }
});
listen("ItemAdd", ({ data }) => {
  const item = wallOf(data);
  room.wall.set(item.id, item);
  tell("wall", item);
});
listen("ItemUpdate", ({ data }) => room.wall.set(data.id, { ...room.wall.get(data.id), ...wallOf(data) }));
listen("ItemRemove", ({ itemId }) => room.wall.delete(Number(itemId)));
const label = (entry) => {
  const { furnitureId: id, type, text } = entry;
  if (type === 0) return room.labels.set(id, { id, text, color: entry.bubbleColor, seen: entry.visibility, open: entry.alwaysOpen });
  const { title, description, xOffset, yOffset, minWidth, minHeight, color, areas } = entry;
  return room.labels.set(id, { id, region: { title, description, xOffset, yOffset, minWidth, minHeight, color, areas: areas.map(({ x, y, width, height }) => [x, y, width, height]) } });
};
listen("FurnitureLabelsAndRegions", ({ entries }) => entries.forEach(label));
listen("FurnitureLabelsAndRegionsUpdate", ({ addedOrUpdated, removedIds }) => {
  addedOrUpdated.forEach(label);
  removedIds.forEach((id) => room.labels.delete(id));
});

// The hotel leaves out the empty rows and columns at the end of a floor.
const sameFloor = (a, b) => {
  const trimmed = (map) => map.split("\r").map((row) => row.replace(/x+$/, "")).join("\r").replace(/\r+$/, "");
  return trimmed(a) === trimmed(b);
};
const rows = () => room.map.split("\r");
const heightAt = (x, y, map = rows()) => {
  const tile = map[y]?.[x];
  return !tile || tile === "x" ? null : parseInt(tile, 36);
};

// Going into the room again makes the hotel describe all of it.
async function enter(id) {
  await ask("other", "OpenFlatConnection", [id, "", -1], "Objects", { timeout: 12_000, tries: 2 });
  await sleep(700);
  if (room.id !== id) throw new Error("You are not in that room");
}
const whole = async () => {
  const id = ext.game.room?.id;
  if (!id) throw new Error("Go into a room first");
  if (!room.complete || !room.map || !room.door || room.id !== id) await enter(id);
  if (!names.has(id)) await ask("other", "GetGuestRoom", [id, 0, 0], "GetGuestRoomResult", { tries: 1, where: ({ values }) => values.data?.flatId === id }).catch(() => null);
};
// From here on, everything is for this room only.
const stay = () => {
  const { id } = room;
  stayWhile(() => room.id === id && room.complete && !room.leaving && ext.game.room?.id === id);
};
const leave = () => stayWhile(null);
const rights = () => (ext.game.room?.controllerLevel ?? 0) > 0 || Boolean(ext.game.room?.isOwner);

Object.assign(ext.parts, { room, roomName, watchRoom: watch, rows, sameFloor, heightAt, enter, whole, stay, leave, rights });
