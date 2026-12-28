const ext = oc.extension();
const { lookOf } = ext.parts;

// The icons of furni, and what they look like. Looks are kept in the browser, so every icon is read once.
const WIDTH = 8;
const PAUSE = 30;
const GIVE_UP = 25;
// After this many in a row, ask whether the pictures still come at all.
const DOUBT = 10;
const BATCH = 100;
const PICTURES = 600;
const RETRY = 30_000;
const DATABASE = "oc-furni-looks";

// Looks by key, null for an icon that shows nothing.
const looks = new Map();
const scan = ext.state({ done: 0, total: 0, busy: false, failed: false, seen: 0 });

let database = null;
const request = (made) => new Promise((done, failed) => Object.assign(made, { onsuccess: () => done(made.result), onerror: () => failed(made.error) }));
// Without a database the looks are only kept until the client closes.
const opened = () => {
  database ??= (async () => {
    const make = indexedDB.open(DATABASE, 1);
    make.onupgradeneeded = () => make.result.createObjectStore("looks");
    const db = await request(make);
    const store = db.transaction("looks").objectStore("looks");
    const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
    keys.forEach((key, at) => looks.set(key, values[at]));
    return db;
  })().catch((error) => (ext.log(error), null));
  return database;
};
let unsaved = [];
async function save() {
  if (!unsaved.length) return;
  const rows = unsaved;
  unsaved = [];
  const db = await opened();
  if (!db) return;
  const store = db.transaction("looks", "readwrite").objectStore("looks");
  for (const [key, look] of rows) store.put(look, key);
}

// The colour and revision are part of the key: a furni that is drawn anew is read anew.
const lookKey = (item) => `${item.file} ${item.revision}`;

function address(item) {
  const settings = ext.game.engine.configuration;
  const path = settings.getProperty("flash.dynamic.download.url") + settings.getProperty("flash.dynamic.icon.download.name.template");
  return path.replace("%revision%", item.revision).replace("%typeid%", item.icon).replace("%param%", item.param).replace(/^\/\//, "https://");
}
// null when the hotel has no icon of it.
async function fetchIcon(item) {
  const answer = await fetch(address(item));
  if (answer.status === 404 || answer.status === 403) return null;
  if (!answer.ok) throw new Error(`icon answered ${answer.status}`);
  good = address(item);
  return createImageBitmap(await answer.blob());
}
// A missing icon fails like a lost connection, and whole rows of old furni have none. One that
// came before is asked again, past the cache.
let good = "";
const alive = () => (good ? fetch(`${good}?${Date.now()}`).then((answer) => answer.ok, () => false) : false);
function pixels(image, width = image.width, height = image.height) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(image, Math.floor((width - image.width) / 2), Math.floor((height - image.height) / 2));
  return pen.getImageData(0, 0, width, height).data;
}

async function read(item) {
  const image = await fetchIcon(item);
  const look = image && lookOf(pixels(image), image.width, image.height);
  image?.close();
  looks.set(lookKey(item), look);
  unsaved.push([lookKey(item), look]);
  return look;
}

// Reads the icons that are not known yet, a few at a time, while `wanted()` holds.
let turn = 0;
async function readAll(items, wanted) {
  const mine = ++turn;
  scan.busy = true;
  scan.failed = false;
  await opened();
  if (mine !== turn) return;
  const todo = items.filter((item) => !looks.has(lookKey(item)));
  Object.assign(scan, { total: items.length, done: items.length - todo.length });
  let [next, silent] = [0, 0];
  const going = () => mine === turn && ext.active && wanted() && silent < GIVE_UP;
  const worker = async () => {
    while (next < todo.length && going()) {
      const item = todo[next++];
      if (looks.has(lookKey(item))) continue;
      try {
        await read(item);
        silent = 0;
      } catch {
        if (++silent === DOUBT && (await alive())) silent = 0;
      }
      if (mine !== turn) return;
      scan.done++;
      if (unsaved.length >= BATCH) {
        save();
        scan.seen++;
      }
      await new Promise((done) => ext.setTimeout(done, PAUSE));
    }
  };
  await Promise.all(Array.from({ length: WIDTH }, worker));
  save();
  if (mine !== turn) return;
  Object.assign(scan, { busy: false, failed: silent >= GIVE_UP, seen: scan.seen + 1 });
}
const stopReading = () => {
  turn++;
  if (scan.busy) scan.busy = false;
  return save();
};
// The database closes after what was still unsaved is in it.
ext.own(() => stopReading().then(async () => (await database)?.close()).catch((error) => ext.log(error)));

// The icon as the client can show it, in the middle of `size` by `size`. `ready` runs when it came in.
const pictures = new Map();
function iconOf(item, size, ready) {
  const key = `${lookKey(item)} ${size}`;
  if (pictures.has(key)) return pictures.get(key);
  pictures.set(key, null);
  fetchIcon(item).then((image) => {
    if (!image || !ext.active) return;
    pictures.set(key, oc.class("BitmapData").fromRgbaBytes(size, size, pixels(image, size, size)));
    image.close();
    ready();
  }, () => ext.setTimeout(() => pictures.delete(key), RETRY));
  if (pictures.size > PICTURES) {
    const [old, picture] = pictures.entries().next().value;
    picture?.dispose();
    pictures.delete(old);
  }
  return null;
}

ext.parts = { ...ext.parts, looks, scan, lookKey, opened, read, readAll, stopReading, iconOf };
