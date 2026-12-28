const ext = oc.extension();

const MOST_EVENTS = 5000;
const MOST_ROOMS = 30;
const MOST_CHARS = 1_500_000;
const ROOM_CHARS = 500_000;

// An item is [type, x, y, z, direction, state, data], under the id of the furni, below zero for one on a wall.
// An event is [time, key, item], with no item for what was taken away.
const PLACE = 4;
const stands = (a, b) => [0, 1, 2, 3].every((at) => a[at] === b[at]);
const turned = (a, b) => a[4] !== b[4];

const apply = (items, key, item) => {
  if (item) items[key] = item;
  else delete items[key];
};
const stateAt = ({ base, events }, count) => {
  const items = { ...base };
  for (let at = 0; at < count; at++) apply(items, events[at][1], events[at][2]);
  return items;
};
// What has to be done to go from one set of items to another, as [key, item].
const changesBetween = (from, to) => [
  ...Object.keys(from).filter((key) => !to[key]).map((key) => [Number(key), null]),
  ...Object.entries(to).filter(([key, item]) => String(from[key]) !== String(item)).map(([key, item]) => [Number(key), item]),
];
const kindOf = (before, after) => (!before ? "Placed" : !after ? "Removed" : stands(before, after) ? "Turned" : "Moved");

// A new state, or a move by a roller or wired, is no step of building: it changes where the item was last written.
const rewrite = (history, key, item) => {
  const event = history.events.findLast((each) => each[1] === key);
  if (event) event[2] = item;
  else history.base[key] = item;
};
const fold = (history, most = MOST_EVENTS) => {
  const over = history.events.length - most;
  if (over <= 0) return;
  for (const [time, key, item] of history.events.splice(0, over)) {
    apply(history.base, key, item);
    history.from = time;
  }
};
// Writes down what differs between `shown`, the end of the history, and the room as it is now.
function record(history, shown, now, time, carried = new Set()) {
  let steps = 0;
  let changed = false;
  for (const [key, item] of changesBetween(shown, now)) {
    const before = shown[key];
    apply(shown, key, item);
    changed = true;
    if (before && item && before[0] === item[0] && (carried.has(key) || (stands(before, item) && !turned(before, item)))) rewrite(history, key, item);
    else steps = history.events.push([time, key, item]);
  }
  if (steps) fold(history);
  return changed;
}
// The room built up from the floor, lowest first and from the back to the front.
const built = (items) => ({
  base: {},
  events: Object.entries(items)
    .sort(([, a], [, b]) => a[3] - b[3] || a[1] + a[2] - (b[1] + b[2]) || a[1] - b[1])
    .map(([key, item]) => [0, Number(key), item]),
});

// The rooms kept, newest first: [{ key, size }]. Returns the ones that stay and the ones that have to go.
function keep(rooms, key, size) {
  const kept = [];
  const gone = [];
  let chars = 0;
  for (const room of [{ key, size }, ...rooms.filter((each) => each.key !== key)]) {
    chars += room.size;
    (kept.length < MOST_ROOMS && chars <= MOST_CHARS ? kept : gone).push(room);
  }
  return { kept, gone };
}
// Makes one room fit, by folding its oldest steps into where it started.
function shrink(history) {
  let size = JSON.stringify(history).length;
  while (size > ROOM_CHARS && history.events.length) {
    fold(history, Math.floor(history.events.length * 0.8));
    size = JSON.stringify(history).length;
  }
  return size;
}

ext.parts = { ...ext.parts, PLACE, MOST_EVENTS, apply, stateAt, changesBetween, kindOf, record, fold, built, keep, shrink };
