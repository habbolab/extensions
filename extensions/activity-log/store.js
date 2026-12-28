const ext = oc.extension();
const { dateOf } = ext.parts;

const NAME = "openclient-activity-log";
const FLUSH = 600;
const BATCH = 1000;
const MOST = 16_000;
const FAR = Number.MAX_SAFE_INTEGER;

const wait = (request) =>
  new Promise((done, failed) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  });
const finish = (work) =>
  new Promise((done, failed) => {
    work.oncomplete = done;
    work.onerror = work.onabort = () => failed(work.error);
  });

const opened = (() => {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => {
    const base = request.result;
    const events = base.createObjectStore("events", { keyPath: "id", autoIncrement: true });
    events.createIndex("at", ["account", "at"]);
    events.createIndex("who", ["account", "who", "at"]);
    events.createIndex("room", ["account", "room", "at"]);
    events.createIndex("peer", ["account", "peer", "at"]);
    events.createIndex("key", ["account", "key"]);
    for (const name of ["people", "rooms", "days"]) base.createObjectStore(name, { keyPath: ["account", "id"] });
    base.createObjectStore("accounts", { keyPath: "id" });
  };
  return wait(request);
})();
opened.catch((error) => ext.fail(error, "opening the log"));

const all = (account) => IDBKeyRange.bound([account], [account, []]);

// People, rooms and days of the account that plays are kept in memory, and written with the events that change them.
const tables = { people: new Map(), rooms: new Map(), days: new Map() };
const revisions = new WeakMap();
const changed = { people: new Set(), rooms: new Set(), days: new Set() };
let account = null;
let queue = [];
let timer = null;
const listeners = new Set();
const tell = (events) => listeners.forEach((listener) => listener(events));

async function flush() {
  timer?.();
  timer = null;
  if (!account || (!queue.length && !Object.values(changed).some((set) => set.size))) return;
  const events = queue;
  queue = [];
  const base = await opened;
  const work = base.transaction(["events", "accounts", ...Object.keys(tables)], "readwrite");
  const done = finish(work);
  for (const event of events) work.objectStore("events").add(event).onsuccess = ({ target }) => (event.id = target.result);
  for (const [name, set] of Object.entries(changed)) {
    for (const id of set) if (tables[name].has(id)) work.objectStore(name).put(tables[name].get(id));
    set.clear();
  }
  work.objectStore("accounts").put({ ...account, last: Date.now() });
  await done;
}
const later = () => (timer ??= ext.setTimeout(() => flush().catch((error) => ext.fail(error, "writing the log")), FLUSH));

const touch = (name, id, fresh) => {
  const table = tables[name];
  if (!table.has(id)) table.set(id, { account: account.id, id, ...fresh });
  const row = table.get(id);
  // A row can have been begun with less than this.
  for (const key in fresh) row[key] ??= fresh[key];
  revisions.set(row, (revisions.get(row) ?? 0) + 1);
  changed[name].add(id);
  later();
  return row;
};

function add(event) {
  event.account = account.id;
  const day = touch("days", dateOf(event.at), { hours: Array(24).fill(0), types: {}, online: 0, balance: {} });
  day.hours[new Date(event.at).getHours()]++;
  day.types[event.type] = (day.types[event.type] ?? 0) + 1;
  queue.push(event);
  later();
  tell([event]);
}

// Writes an event that was read again, with what is known of it now.
async function change(event, news) {
  Object.assign(event, news);
  const base = await opened;
  const work = base.transaction("events", "readwrite");
  const done = finish(work);
  work.objectStore("events").put(event);
  await done;
  tell([]);
}

async function readTables(id) {
  const base = await opened;
  const work = base.transaction(Object.keys(tables));
  const rows = await Promise.all(Object.keys(tables).map((name) => wait(work.objectStore(name).getAll(all(id)))));
  return Object.fromEntries(Object.keys(tables).map((name, at) => [name, new Map(rows[at].map((row) => [row.id, row]))]));
}

async function use(next) {
  if (account?.id === next.id) return Object.assign(account, next);
  await flush();
  const base = await opened;
  const known = await wait(base.transaction("accounts").objectStore("accounts").get(next.id));
  const found = await readTables(next.id);
  for (const [name, table] of Object.entries(tables)) {
    table.clear();
    for (const [id, row] of found[name]) table.set(id, row);
  }
  account = { balances: {}, ...known, ...next };
  later();
  tell([]);
  return account;
}

const has = async (key) => {
  if (queue.some((event) => event.key === key)) return true;
  const base = await opened;
  return (await wait(base.transaction("events").objectStore("events").index("key").count([account.id, key]))) > 0;
};

// The key `steps` back from the end of a range, or null when the range is shorter.
const stepBack = (index, range, steps) =>
  new Promise((done, failed) => {
    const request = index.openKeyCursor(range, "prev");
    let moved = false;
    request.onerror = () => failed(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || moved) return done(cursor?.key ?? null);
      moved = true;
      cursor.advance(steps);
    };
  });

// Reads backwards from `before`, newest first, until `limit` events pass the test. Who, room or peer narrow it down.
async function read(id, { who, room, peer, before = FAR, after = 0, limit = 300, test = () => true, stop = () => false } = {}) {
  await flush();
  const base = await opened;
  const [name, value] = [["who", who], ["room", room], ["peer", peer]].find(([, value]) => value != null) ?? ["at"];
  const start = name === "at" ? [id] : [id, value];
  const first = [...start, Math.max(after, 0)];
  let last = [...start, Math.min(before, FAR)];
  const rows = [];
  let steps = BATCH;
  while (!stop() && first.at(-1) < last.at(-1)) {
    const index = base.transaction("events").objectStore("events").index(name);
    const edge = await stepBack(index, IDBKeyRange.bound(first, last, false, true), steps);
    const batch = await wait(index.getAll(IDBKeyRange.bound(edge ?? first, last, false, true)));
    for (const event of batch.reverse()) {
      if (!test(event)) continue;
      // Events of the same moment stay together, as the next page starts before the last one.
      if (rows.length >= limit && event.at !== rows.at(-1).at) return { rows, more: true };
      rows.push(event);
    }
    if (!edge) break;
    last = edge;
    steps = Math.min(steps * 2, MOST);
  }
  return { rows, more: false };
}

// Events of one account mostly have numbers in a row, and a row goes at once.
function removeAll(events, ids) {
  ids.sort((a, b) => a - b);
  for (let at = 0; at < ids.length; ) {
    let end = at;
    while (ids[end + 1] === ids[end] + 1) end++;
    events.delete(IDBKeyRange.bound(ids[at], ids[end]));
    at = end + 1;
  }
}

async function trim({ keep, days }) {
  if (!account) return 0;
  const range = all(account.id);
  const base = await opened;
  const work = base.transaction("events", "readwrite");
  const done = finish(work);
  const events = work.objectStore("events");
  const index = events.index("at");
  const extra = Math.max(0, (await wait(index.count(range))) - keep);
  const many = extra ? await wait(index.getAllKeys(range, extra)) : [];
  const old = days > 0 ? await wait(index.getAllKeys(IDBKeyRange.bound([account.id], [account.id, Date.now() - days * 86_400_000]))) : [];
  const gone = old.length > many.length ? old : many;
  removeAll(events, gone);
  await done;
  return gone.length;
}

async function forget(id) {
  if (account?.id === id) {
    queue = [];
    for (const [name, table] of Object.entries(tables)) {
      table.clear();
      changed[name].clear();
    }
  }
  const base = await opened;
  const work = base.transaction(["events", "accounts", ...Object.keys(tables)], "readwrite");
  const done = finish(work);
  for (const name of Object.keys(tables)) work.objectStore(name).delete(all(id));
  if (account?.id !== id) work.objectStore("accounts").delete(id);
  const events = work.objectStore("events");
  removeAll(events, await wait(events.index("at").getAllKeys(all(id))));
  await done;
  tell([]);
}

ext.own(() => flush().catch(() => {}));
ext.listen(window, "pagehide", () => flush().catch(() => {}));

ext.parts.store = {
  use,
  add,
  change,
  has,
  read,
  trim,
  forget,
  flush,
  touch,
  get account() {
    return account;
  },
  accounts: async () => wait((await opened).transaction("accounts").objectStore("accounts").getAll()),
  count: async (id) => wait((await opened).transaction("events").objectStore("events").index("at").count(all(id))),
  tablesOf: (id) => (id === account?.id ? tables : readTables(id)),
  // Goes up when a person, room or day changes.
  revisionOf: (row) => revisions.get(row) ?? 0,
  person: (id) => tables.people.get(id),
  room: (id) => tables.rooms.get(id),
  watch: (listener) => {
    listeners.add(listener);
    return ext.own(() => listeners.delete(listener));
  },
};
