const ext = oc.extension();

// Rooms as you left them, the longest unvisited dropped first once they take too much of the browser.
const MOST_CHARS = 800_000;
const MOST_ROOMS = 80;

const keyOf = (id) => `room ${String(oc.session?.server ?? "")} ${id}`;
// [[key, time, length]], the last visited first.
const index = () => ext.storage.get("rooms", []);
const readRoom = (id) => ext.storage.get(keyOf(id), null);
const forgetRoom = (id) => {
  ext.storage.remove(keyOf(id));
  ext.storage.set("rooms", index().filter(([key]) => key !== keyOf(id)));
};
const forgetAll = () => {
  for (const [key] of index()) ext.storage.remove(key);
  ext.storage.set("rooms", []);
};

// False when one room is too large to keep.
function keepRoom(id, items, time = Date.now()) {
  const room = { time, items };
  const length = JSON.stringify(room).length;
  if (length > MOST_CHARS / 2) {
    forgetRoom(id);
    return false;
  }
  const key = keyOf(id);
  const rooms = [[key, time, length], ...index().filter(([other]) => other !== key)];
  let total = 0;
  const kept = rooms.filter(([, , size], at) => (total += size) <= MOST_CHARS && at < MOST_ROOMS);
  for (const [other] of rooms.slice(kept.length)) ext.storage.remove(other);
  ext.storage.set(key, room);
  ext.storage.set("rooms", kept);
  return true;
}

ext.parts = { ...ext.parts, readRoom, keepRoom, forgetRoom, forgetAll, keptRooms: () => index().length };
