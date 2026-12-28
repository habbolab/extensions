const ext = oc.extension();

const FORMAT = "openclient-extension-backup";
const MOST_CHARS = 300 * 1024 * 1024;
const ID = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
// The databases extensions keep, made here and never from what a file says.
const DATABASES = {
  "activity-log": {
    name: "openclient-activity-log",
    stores: {
      events: {
        options: { keyPath: "id", autoIncrement: true },
        indexes: { at: ["account", "at"], who: ["account", "who", "at"], room: ["account", "room", "at"], peer: ["account", "peer", "at"], key: ["account", "key"] },
      },
      people: { options: { keyPath: ["account", "id"] } },
      rooms: { options: { keyPath: ["account", "id"] } },
      days: { options: { keyPath: ["account", "id"] } },
      accounts: { options: { keyPath: "id" } },
    },
  },
  "room-look": { name: "openclient-room-look", stores: { pictures: { options: { keyPath: "id" } } } },
  "room-tools": { name: "openclient-room-tools", stores: Object.fromEntries(["records", "builds", "variables", "projects", "texts"].map((store) => [store, { options: { keyPath: "id" } }])) },
};

const kindOf = (value) => Object.prototype.toString.call(value).slice(8, -1);
const plain = (value) => kindOf(value) === "Object";
const BYTES = ["Uint8Array", "Uint8ClampedArray", "Int8Array", "Uint16Array", "Int16Array", "Uint32Array", "Int32Array", "Float32Array", "Float64Array"];

// A database keeps more than JSON knows: what is not is written with its kind.
function pack(value) {
  if (Array.isArray(value)) return value.map(pack);
  if (value === null || typeof value != "object") return value;
  const kind = kindOf(value);
  if (kind === "Date") return { $kind: kind, value: value.getTime() };
  if (kind === "Set" || kind === "Map") return { $kind: kind, value: pack([...value]) };
  if (kind === "ArrayBuffer") return { $kind: kind, value: [...new Uint8Array(value)] };
  if (BYTES.includes(kind)) return { $kind: kind, value: [...value] };
  if (kind !== "Object") throw new Error(`A ${kind} can not be saved`);
  const out = Object.fromEntries(Object.entries(value).map(([key, each]) => [key, pack(each)]));
  return "$kind" in out ? { $kind: "Object", value: out } : out;
}
function unpack(value) {
  if (Array.isArray(value)) return value.map(unpack);
  if (value === null || typeof value != "object") return value;
  const inside = (object) => Object.fromEntries(Object.entries(object).map(([key, each]) => [key, unpack(each)]));
  const kind = value.$kind;
  if (kind === undefined) return inside(value);
  if (kind === "Object") return inside(value.value);
  if (kind === "Date") return new Date(value.value);
  if (kind === "Set") return new Set(unpack(value.value));
  if (kind === "Map") return new Map(unpack(value.value));
  if (kind === "ArrayBuffer") return new Uint8Array(value.value).buffer;
  if (BYTES.includes(kind)) return new globalThis[kind](value.value);
  throw new Error("The file holds something this can not read");
}

const only = (object, keys, what) => {
  if (!plain(object)) throw new Error(`${what} is damaged`);
  for (const key of Object.keys(object)) if (!keys.includes(key)) throw new Error(`${what} has something that does not belong: ${key.slice(0, 40)}`);
};
const validKey = (key) => typeof key == "string" || Number.isFinite(key) || (Array.isArray(key) && key.every(validKey));

function checkEntry(entry, seen) {
  only(entry, ["id", "name", "storage", "database"], "An entry");
  const { id, name, storage, database } = entry;
  if (typeof id != "string" || !ID.test(id) || seen.has(id)) throw new Error("The file has an extension with no good name, or one twice");
  seen.add(id);
  if (typeof name != "string" || name.length > 100) throw new Error(`${id} has no name`);
  if (!plain(storage)) throw new Error(`The settings of ${id} are damaged`);
  if (database === undefined) return;
  const known = Object.hasOwn(DATABASES, id) ? DATABASES[id] : null;
  if (!known) throw new Error(`${id} has no database of its own`);
  only(database, Object.keys(known.stores), `The database of ${id}`);
  for (const [store, records] of Object.entries(database)) {
    const { keyPath } = known.stores[store].options;
    const keyed = (record) => plain(record) && [keyPath].flat().every((key) => validKey(record[key]));
    if (!Array.isArray(records) || !records.every(keyed)) throw new Error(`The database of ${id} is damaged`);
  }
}

// Throws unless the whole file is what a backup of this kind is.
function readBackup(text) {
  if (text.length > MOST_CHARS) throw new Error("The file is too big");
  let file;
  try {
    file = JSON.parse(text, (key, value) => {
      if (key === "__proto__") throw new Error("bad key");
      return value;
    });
  } catch {
    throw new Error("This is not a backup file");
  }
  if (!plain(file) || file.format !== FORMAT) throw new Error("This is not a backup file");
  if (file.version !== 1) throw new Error("This backup is of a newer kind");
  only(file, ["format", "version", "made", "extensions"], "The file");
  if (!Array.isArray(file.extensions) || typeof file.made != "string") throw new Error("The file is damaged");
  const seen = new Set();
  for (const entry of file.extensions) checkEntry(entry, seen);
  return file;
}

const writeBackup = (extensions, made = new Date()) => JSON.stringify({ format: FORMAT, version: 1, made: made.toISOString(), extensions });

// Keys of servers and the yes to send to them stay on this computer.
function leaveOut(id, storage) {
  if (id !== "translate" || !plain(storage.options)) return storage;
  const { key, agreed, server, ...options } = storage.options;
  return { ...storage, options };
}

// What would act on its own comes in off, whoever made the file.
function quiet(id, storage) {
  const each = (key, change) => (Array.isArray(storage[key]) ? { ...storage, [key]: storage[key].map((item) => (plain(item) ? { ...item, ...change } : item)) } : storage);
  if (id === "packet-triggers") return each("rules", { on: false });
  if (id === "script-pad") return each("scripts", { auto: false, trusted: false });
  if (id === "auto-greet" && plain(storage.settings)) return { ...storage, settings: { ...storage.settings, on: false } };
  if (id === "translate" && plain(storage.options)) return { ...storage, options: { ...storage.options, server: false, agreed: "" } };
  return storage;
}
const acts = (entry) => quiet(entry.id, entry.storage) !== entry.storage;

// The same data, however its keys are ordered.
const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : plain(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value);
const same = (a, b) => JSON.stringify(sorted([a?.storage, a?.database ?? null])) === JSON.stringify(sorted([b?.storage, b?.database ?? null]));

const many = (count, word) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
function holds(entry) {
  const size = Math.max(1, Math.round(JSON.stringify([entry.storage, entry.database ?? {}]).length / 1024));
  const records = Object.values(entry.database ?? {}).reduce((sum, list) => sum + list.length, 0);
  return [size < 1024 ? `${size} KB` : `${(size / 1024).toFixed(1)} MB`, records && many(records, "record")].filter(Boolean).join(", ");
}

ext.parts = { ...ext.parts, DATABASES, pack, unpack, readBackup, writeBackup, leaveOut, quiet, acts, same, holds, many };
