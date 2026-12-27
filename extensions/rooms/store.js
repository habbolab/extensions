const ext = oc.extension();

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MOST = 2000;

const changes = ext.state({ at: 0 });
const fresh = () => ({ rooms: {}, kept: [], spots: {} });
// Kept for each account. Before the login there is nobody to keep it for.
let book = ext.state(fresh());
let account = "";

const save = (key) => {
  book[key] = Array.isArray(book[key]) ? [...book[key]] : { ...book[key] };
  changes.at++;
};
function open(id) {
  const name = `book:${oc.session?.server ?? ""}:${id}`;
  if (!id || account === name) return;
  account = name;
  book = ext.state(fresh(), { persist: name });
  changes.at++;
}
const room = (id) => book.rooms[id];
const rooms = () => Object.entries(book.rooms).map(([id, known]) => ({ id: Number(id), ...known }));
const nameOf = (id) => room(id)?.name || book.kept.find((each) => each.id === id)?.name || `Room ${id}`;

function visit(id, now = Date.now()) {
  const known = (book.rooms[id] ??= { first: now, visits: 0, time: 0 });
  known.visits++;
  known.last = now;
  trim();
  save("rooms");
}
function stayed(id, time, now = Date.now()) {
  if (!room(id)) return;
  room(id).time += time;
  room(id).last = now;
  save("rooms");
}
function trim() {
  const all = rooms();
  if (all.length <= MOST) return;
  const spare = all.filter(({ id }) => !book.spots[id]).sort((a, b) => a.last - b.last);
  for (const { id } of spare.slice(0, all.length - MOST)) delete book.rooms[id];
}
// What the hotel says about a room that is in one of the lists.
function learn({ id, name, owner, picture }) {
  if (room(id)) {
    Object.assign(room(id), { name, owner, picture: picture || undefined });
    save("rooms");
  }
  const kept = book.kept.find((each) => each.id === id);
  if (!kept) return;
  Object.assign(kept, { name, owner });
  save("kept");
}

const isKept = (id) => book.kept.some((each) => each.id === id);
function keep({ id, name = "", owner = "", note = "" }) {
  if (isKept(id)) return false;
  book.kept.push({ id, name, owner, note });
  save("kept");
  return true;
}
function drop(id) {
  book.kept = book.kept.filter((each) => each.id !== id);
  save("kept");
}
function noted(id, note) {
  const kept = book.kept.find((each) => each.id === id);
  if (!kept || kept.note === note) return;
  kept.note = note;
  save("kept");
}
function shift(id, by) {
  const list = book.kept;
  const at = list.findIndex((each) => each.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.length) return;
  [list[at], list[to]] = [list[to], list[at]];
  save("kept");
}

// One room on a line: number; name; owner; note. Only the number has to be there.
const clean = (text) => String(text ?? "").replace(/;/g, ",").replace(/\s+/g, " ").trim();
const write = () => book.kept.map(({ id, name, owner, note }) => [id, clean(name), clean(owner), clean(note)].join("; ").replace(/[ ;]+$/, "")).join("\n");
function read(text) {
  let added = 0;
  for (const line of String(text).split(/\r?\n/)) {
    const [number, name, owner, ...note] = line.split(";").map((part) => part.trim());
    if (/^\d{1,10}$/.test(number) && Number(number) > 0 && keep({ id: Number(number), name, owner, note: note.join(", ") })) added++;
  }
  return added;
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const spotsOf = (id) => book.spots[id] ?? [];
function mark(id, name, x, y) {
  book.spots[id] = [...spotsOf(id).filter((spot) => !same(spot.name, name)), { name, x, y }].sort((a, b) => a.name.localeCompare(b.name));
  save("spots");
}
function unmark(id, name) {
  book.spots[id] = spotsOf(id).filter((spot) => spot.name !== name);
  if (!book.spots[id].length) delete book.spots[id];
  save("spots");
}
const spot = (id, name) => spotsOf(id).find((each) => same(each.name, name)) ?? spotsOf(id).find((each) => each.name.toLowerCase().startsWith(name.toLowerCase()));

const byName = (a, b) => (a.name ?? "").localeCompare(b.name ?? "");
const SORTS = {
  last: (a, b) => b.last - a.last,
  visits: (a, b) => b.visits - a.visits || b.last - a.last,
  time: (a, b) => b.time - a.time,
  name: byName,
  owner: (a, b) => (a.owner ?? "").localeCompare(b.owner ?? "") || byName(a, b),
};
const search = (words, sort) => {
  const find = words.trim().toLowerCase();
  return rooms().filter(({ id, name, owner }) => [name, owner, id].some((text) => String(text ?? "").toLowerCase().includes(find))).sort(SORTS[sort]);
};

const plural = (number, word) => `${(number ?? 0).toLocaleString("en")} ${word}${number === 1 ? "" : "s"}`;
const STEPS = [[365 * DAY, "year"], [30 * DAY, "month"], [DAY, "day"], [HOUR, "hour"], [MINUTE, "minute"]];
function ago(at, now = Date.now()) {
  if (!at) return "";
  const step = STEPS.find(([length]) => now - at >= length);
  return step ? `${plural(Math.floor((now - at) / step[0]), step[1])} ago` : "just now";
}
const lasted = (time = 0) => {
  const minutes = Math.floor(time / MINUTE);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60).toLocaleString("en")} h ${minutes % 60} min`;
};

ext.parts = {
  ...ext.parts,
  store: { changes, open, room, nameOf, visit, stayed, learn, isKept, keep, drop, noted, shift, write, read, spotsOf, mark, unmark, spot, search, get kept() { return book.kept; }, get rooms() { return book.rooms; }, get spots() { return book.spots; } },
  MINUTE, plural, ago, lasted,
};
