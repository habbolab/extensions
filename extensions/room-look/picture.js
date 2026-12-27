const ext = oc.extension();

const NAME = "openclient-room-look";
const MOST = 30;
const SIDE = 1600;
const FILE_BYTES = 25 * 1024 * 1024;
const KEPT_CHARS = 4 * 1024 * 1024;

const wait = (request) =>
  new Promise((done, failed) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  });
let opened = null;
const table = async (mode) => {
  opened ??= (() => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pictures", { keyPath: "id" });
    return wait(request);
  })();
  return (await opened).transaction("pictures", mode).objectStore("pictures");
};

const known = ext.state({ pictures: [] });
const loaded = new Map();
ext.guard(async () => (known.pictures = (await wait((await table("readonly")).getAll())).map(({ source, ...about }) => about)), "reading the pictures")();

// The picture with this id as { name, width, height, image, bitmap }, or null while it is read.
function pictureOf(id) {
  if (!id) return null;
  if (!loaded.has(id)) {
    loaded.set(id, null);
    ext.guard(async () => {
      const found = await wait((await table("readonly")).get(id));
      if (!found) return;
      const image = new Image();
      image.src = found.source;
      await image.decode();
      loaded.set(id, { ...found, image, bitmap: await ext.ui.bitmap(found.source) });
      known.pictures = [...known.pictures];
    }, "reading a picture")();
  }
  return loaded.get(id);
}

async function shrink(file) {
  if (file.size > FILE_BYTES) throw new Error("This file is bigger than 25 MB");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("This file is not a picture");
  });
  const canvas = document.createElement("canvas");
  for (let share = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height)); ; share *= 0.7) {
    canvas.width = Math.max(1, Math.round(bitmap.width * share));
    canvas.height = Math.max(1, Math.round(bitmap.height * share));
    const pen = canvas.getContext("2d");
    pen.imageSmoothingQuality = "high";
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const source = share === 1 && file.type === "image/png" ? canvas.toDataURL() : canvas.toDataURL("image/webp", 0.92);
    if (source.length <= KEPT_CHARS) return { source, width: canvas.width, height: canvas.height };
  }
}

async function addPicture(file) {
  if (known.pictures.length >= MOST) throw new Error(`There are ${MOST} pictures already`);
  const { source, ...size } = await shrink(file);
  const about = { id: crypto.randomUUID(), name: file.name, at: Date.now(), ...size };
  await wait((await table("readwrite")).put({ ...about, source }));
  known.pictures = [...known.pictures, about];
  return about;
}
async function removePicture(id) {
  await wait((await table("readwrite")).delete(id));
  loaded.delete(id);
  known.pictures = known.pictures.filter((each) => each.id !== id);
}

ext.parts = { ...ext.parts, known, pictureOf, addPicture, removePicture };
