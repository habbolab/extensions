const ext = oc.extension();
const { addPhoto, keepPicture, pictureOf, roomName, roomId, readInventory, takePhoto, photos } = ext.parts;

const PICTURES = /^external_image_wallitem_(poster|photo)/;
const WALL = 20;

// The address of the pictures of the hotel. The one for players is the same, over https.
const secure = (url) => url.replace(/^http:/, "https:");
const baseOf = () => secure(ext.game.engine?.getProperty?.("stories.image_url_base") ?? "");
// Only pictures of the hotel are fetched, whatever a furni says.
const isHotel = (url) => {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && (url.startsWith(baseOf() || "-") || /(^|\.)habbo\.(com|nl|de|fr|it|es|fi|com\.br|com\.tr)$/.test(hostname));
  } catch {
    return false;
  }
};

// What a photo furni says about itself: { url, by, byId, time, caption }, or null.
function readPhoto(text, className, base) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const value = (key, other) => String(data?.[key] || data?.[other] || "");
  let url = value("w", "url");
  if (!url) return null;
  if (!url.startsWith("http")) url = `${base}${className.includes("poster") ? "" : "postcards/selfie/"}${url.endsWith(".png") ? url : `${url}.png`}`;
  return { url: secure(url), by: value("n", "creator_name"), byId: Number(value("s", "creator_id")) || 0, time: Number(value("t", "time")) || 0, caption: value("m", "caption") };
}
// The same picture has one id, also when the address is given in another way.
const idOf = (url) => secure(url).replace(/^https:\/\/[^/]+\//, "").replace(/\.png$/, "").replace(/_small$/, "");

// Fetches a picture that is not kept yet. A picture of the hotel can be gone later.
async function keep(id, url) {
  if (!isHotel(url) || (await pictureOf(id))) return;
  const answer = await fetch(url);
  if (answer.ok) await keepPicture(id, await answer.blob());
}
const keepLater = (id, url) => keep(id, url).then(() => ext.parts.drawAgain?.(id), (error) => ext.log(error.message));

const classOf = (typeId) => ext.game.engine?.sessionDataManager?.getWallItemData(typeId)?.className ?? "";

function addItem(text, className, more) {
  const found = readPhoto(text, className, baseOf());
  if (!found) return 0;
  const id = idOf(found.url);
  const { byId, ...photo } = found;
  const added = addPhoto({ id, ...photo, time: photo.time || Date.now(), ...more });
  if (photos.find((each) => each.id === id)) keepLater(id, photo.url);
  return added ? 1 : 0;
}

// Your own photos on the walls here: those that are yours, or that you made.
function readRoom() {
  const { engine, room, me } = ext.game;
  let added = 0;
  if (!room || !me) return added;
  for (const item of room.wallItems ?? []) {
    const className = classOf(item.typeId);
    if (!PICTURES.test(className)) continue;
    const text = engine.getRoomObject(room.id, item.id, WALL)?.getModel()?.getString("furniture_data") ?? "";
    const found = readPhoto(text, className, baseOf());
    if (!found || (item.ownerId !== me.id && found.byId !== me.id)) continue;
    added += addItem(text, className, { kind: "hung", room: roomName() });
  }
  return added;
}

// The photos in your inventory, those that do not hang somewhere.
async function readOwn() {
  let added = 0;
  for (const item of await readInventory()) {
    const className = item.wall ? classOf(item.type) : "";
    if (PICTURES.test(className)) added += addItem(item.state, className, { kind: "item" });
  }
  return added;
}

// The camera of the game gives the address of every picture it makes, and says when one is bought.
let last = "";
ext.packets.intercept("in", "CameraStorageUrl", ({ values }) => {
  const path = String(values.url ?? "");
  if (!path || !roomId()) return;
  const url = secure(path.startsWith("http") ? path : `${baseOf()}${path}`);
  last = idOf(url);
  addPhoto({ id: last, url, kind: "camera", time: Date.now(), room: roomName() }, { again: true });
  keepLater(last, url);
});
ext.packets.intercept("in", "CameraPurchaseOK", () => {
  if (last) photos.update((photo) => photo.id === last, { kind: "bought" });
});

const blobOf = (canvas) => new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The picture could not be written")))));
// A picture of your own of the whole room. It only lives in this browser.
async function snap() {
  const canvas = takePhoto({ avatars: true, walls: true, background: true, scale: 1 });
  const [time, room] = [Date.now(), roomName()];
  const id = `snap-${time}`;
  await keepPicture(id, await blobOf(canvas));
  if (!addPhoto({ id, kind: "snap", time, room, by: ext.game.me?.name ?? "" })) throw new Error("The album is full");
  return id;
}

ext.parts = { ...ext.parts, PICTURES, readPhoto, idOf, isHotel, addItem, readRoom, readOwn, snap, keepLater };
