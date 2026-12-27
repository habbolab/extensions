const ext = oc.extension();

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// What the hotel told about somebody is good for this long.
const FRESH = 7 * DAY;

const live = new Map();
const categories = new Map();
const changes = ext.state({ at: 0, loaded: false });
const changed = () => void changes.at++;
const fresh = () => ({ people: {}, removed: [] });
// What is kept of the friends of this account. Before the login there is nobody to keep it for.
let book = ext.state(fresh());
let account = "";

const save = (key = "people") => {
  book[key] = Array.isArray(book[key]) ? [...book[key]] : { ...book[key] };
  changed();
};
function open(id) {
  const name = `book:${oc.session?.server ?? ""}:${id}`;
  if (!id || account === name) return;
  account = name;
  live.clear();
  book = ext.state(fresh(), { persist: name });
  changes.loaded = false;
  changed();
}
const person = (id) => book.people[id] ?? {};
const touch = (id, more) => Object.assign((book.people[id] ??= {}), more);

// Reads a friend the hotel sent. A number below zero is a group chat.
function meet(data, now = Date.now()) {
  if (data.id <= 0) return null;
  const before = live.get(data.id);
  const online = Boolean(data.online);
  const turned = Boolean(before) && before.online !== online;
  const friend = {
    id: data.id, name: data.name, figure: data.figure, motto: data.motto, online, follow: online && Boolean(data.followingAllowed), category: data.categoryId, relation: data.relationshipStatus ?? 0,
    since: online ? (turned ? now : (before?.since ?? 0)) : 0,
    room: online ? (before?.room ?? "") : "",
  };
  live.set(friend.id, friend);
  touch(friend.id, { name: friend.name, ...((online || turned) && { last: now }) });
  return turned ? friend : null;
}
function forget(id) {
  live.delete(id);
  const known = book.people[id];
  if (known && !known.note) delete book.people[id];
}
// While somebody is online, that is when they were last seen.
const stamp = (now = Date.now()) => {
  let any = false;
  for (const { id, online } of live.values()) if (online) any = Boolean(touch(id, { last: now }));
  if (any) save();
};

const friends = () => [...live.values()];
const told = ({ asked = 0 }, now = Date.now()) => now - asked < FRESH;
// Only what the hotel told counts: somebody can have been online while you were not.
const idle = (days, now = Date.now()) => friends().filter(({ id, online }) => {
  const known = person(id);
  return !online && told(known, now) && !known.hidden && known.last && now - known.last > days * DAY;
});
const unasked = (days, now = Date.now()) => friends().filter(({ id, online }) => {
  const known = person(id);
  return !online && !told(known, now) && !(now - known.last < days * DAY);
});

const plural = (number, word) => `${number.toLocaleString("en")} ${word}${number === 1 ? "" : "s"}`;
const STEPS = [[365 * DAY, "year"], [30 * DAY, "month"], [DAY, "day"], [HOUR, "hour"], [MINUTE, "minute"]];
function ago(at, now = Date.now()) {
  if (!at) return "";
  const step = STEPS.find(([length]) => now - at >= length);
  return step ? `${plural(Math.floor((now - at) / step[0]), step[1])} ago` : "just now";
}
const clock = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const lastOf = ({ id, online, since }) => {
  if (online) return since ? `since ${clock(since)}` : "now";
  const { last, hidden } = person(id);
  return last ? ago(last) : hidden ? "hidden" : "";
};

const FILTERS = {
  all: () => true,
  online: ({ online }) => online,
  offline: ({ online }) => !online,
  notes: ({ id }) => Boolean(person(id).note),
  hearts: ({ relation }) => relation === 1,
  smiles: ({ relation }) => relation === 2,
  bobbas: ({ relation }) => relation === 3,
};
const byName = (a, b) => a.name.localeCompare(b.name);
const SORTS = {
  name: byName,
  online: (a, b) => b.online - a.online || byName(a, b),
  last: (a, b) => b.online - a.online || (person(b.id).last ?? 0) - (person(a.id).last ?? 0) || byName(a, b),
  oldest: (a, b) => a.online - b.online || (person(a.id).last ?? Infinity) - (person(b.id).last ?? Infinity) || byName(a, b),
};
const has = (words, ...texts) => texts.some((text) => String(text ?? "").toLowerCase().includes(words.trim().toLowerCase()));
const search = ({ find = "", filter = "all", sort = "name" } = {}) => {
  const fits = FILTERS[filter] ?? (({ category }) => `category ${category}` === filter);
  return friends().filter((friend) => fits(friend) && has(find, friend.name, friend.motto, friend.room, person(friend.id).note)).sort(SORTS[sort]);
};

ext.parts = {
  ...ext.parts,
  store: { live, categories, changes, changed, save, open, person, touch, meet, forget, stamp, friends, idle, unasked, search, get removed() { return book.removed; }, get people() { return book.people; }, clearRemoved: () => { book.removed = []; changed(); } },
  DAY, MINUTE, ago, clock, lastOf, plural, has, byName,
};
