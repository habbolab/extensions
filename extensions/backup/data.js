const ext = oc.extension();
const { DATABASES, pack, unpack, leaveOut, quiet } = ext.parts;

const PREFIX = "openclient.ext.";
const SKIP = ["openclient", ext.id];
const SETTLE = 400;

const wait = (request) =>
  new Promise((done, failed) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  });

const readStorage = (id) => {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + id) ?? "{}");
  } catch {
    return {};
  }
};

async function open(known) {
  const request = indexedDB.open(known.name);
  request.onupgradeneeded = () => {
    for (const [name, { options, indexes = {} }] of Object.entries(known.stores)) {
      const store = request.result.createObjectStore(name, options);
      for (const [index, path] of Object.entries(indexes)) store.createIndex(index, path);
    }
  };
  return wait(request);
}

async function readDatabase(id) {
  const known = DATABASES[id];
  if (!known || !(await indexedDB.databases()).some((each) => each.name === known.name)) return undefined;
  const base = await open(known);
  try {
    const out = {};
    for (const name of Object.keys(known.stores))
      if (base.objectStoreNames.contains(name)) out[name] = pack(await wait(base.transaction(name).objectStore(name).getAll()));
    return Object.values(out).some((list) => list.length) ? out : undefined;
  } finally {
    base.close();
  }
}

// All of the database at once: it is replaced as a whole or stays as it was.
async function writeDatabase(id, database) {
  const base = await open(DATABASES[id]);
  try {
    const names = Object.keys(DATABASES[id].stores);
    const records = names.map((name) => unpack(database?.[name] ?? []));
    const work = base.transaction(names, "readwrite");
    const done = new Promise((finish, failed) => {
      work.oncomplete = finish;
      work.onerror = work.onabort = () => failed(work.error);
    });
    try {
      names.forEach((name, at) => {
        const store = work.objectStore(name);
        store.clear();
        for (const record of records[at]) store.put(record);
      });
    } catch (error) {
      work.abort();
      done.catch(() => {});
      throw error;
    }
    await done;
  } finally {
    base.close();
  }
}

// What there is now of every extension that keeps something.
async function readAll() {
  oc.sdk.flush();
  const installed = await oc.extensions.list();
  const ids = new Set(Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length)));
  for (const id of Object.keys(DATABASES)) ids.add(id);
  const found = [];
  for (const id of ids) {
    if (SKIP.includes(id)) continue;
    const storage = leaveOut(id, readStorage(id));
    const database = await readDatabase(id);
    if (!Object.keys(storage).length && !database) continue;
    const name = installed.find((item) => item.id === id)?.name ?? id;
    found.push({ id, name, storage, ...(database && { database }) });
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

// Puts one extension's data in place of what is there. The extension is off while that happens, so it does not write
// what it had back over it.
async function restore(entry) {
  const item = (await oc.extensions.list()).find((each) => each.id === entry.id);
  const running = item?.running;
  if (running) {
    await oc.extensions.enable(entry.id, false);
    await new Promise((done) => ext.setTimeout(done, SETTLE));
  }
  try {
    oc.sdk.flush();
    const before = localStorage.getItem(PREFIX + entry.id);
    const kept = leaveOut(entry.id, quiet(entry.id, entry.storage));
    // A server key is not in a backup, so the one here stays.
    const here = entry.id === "translate" ? readStorage(entry.id).options?.key : undefined;
    const storage = here ? { ...kept, options: { ...kept.options, key: here } } : kept;
    localStorage.setItem(PREFIX + entry.id, JSON.stringify(storage));
    try {
      if (DATABASES[entry.id] && entry.database) await writeDatabase(entry.id, entry.database);
    } catch (error) {
      if (before === null) localStorage.removeItem(PREFIX + entry.id);
      else localStorage.setItem(PREFIX + entry.id, before);
      throw error;
    }
  } finally {
    if (running) await oc.extensions.enable(entry.id, true);
  }
}

ext.parts = { ...ext.parts, readAll, restore };
