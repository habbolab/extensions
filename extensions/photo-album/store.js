const ext = oc.extension();

// One entry for every picture: { id, url, kind, time, by, caption, room, folder }. A snap has no address.
// The pictures themselves are kept in the database of the browser, under the same id.
const MOST = 500;
const photos = ext.list("photos", { persist: true });
const folders = ext.list("folders", { persist: true, max: 50 });

const KINDS = { camera: "Camera", bought: "Bought", item: "In inventory", hung: "In a room", snap: "Snap" };

let database = null;
const open = () =>
  (database ??= new Promise((done, failed) => {
    const request = indexedDB.open("openclient-photo-album", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pictures");
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  }));
async function inStore(mode, run) {
  const db = await open();
  return new Promise((done, failed) => {
    const deal = db.transaction("pictures", mode);
    const request = run(deal.objectStore("pictures"));
    deal.oncomplete = () => done(request.result);
    deal.onerror = () => failed(deal.error);
    deal.onabort = () => failed(deal.error);
  });
}
const keepPicture = (id, blob) => inStore("readwrite", (store) => store.put(blob, id));
const pictureOf = (id) => inStore("readonly", (store) => store.get(id));
const dropPicture = (id) => inStore("readwrite", (store) => store.delete(id));

// Adds a picture, or says more about one that is there. What you chose, the folder, stays.
function addPhoto(entry, { again = false } = {}) {
  const gone = ext.storage.get("removed", []);
  if (gone.includes(entry.id)) {
    if (!again) return false;
    ext.storage.set("removed", gone.filter((id) => id !== entry.id));
  }
  const before = photos.find((photo) => photo.id === entry.id);
  if (before) {
    const more = Object.fromEntries(Object.entries(entry).filter(([key, value]) => value && value !== before[key] && key !== "time" && !(key === "kind" && before.kind === "bought")));
    if (Object.keys(more).length) photos.update(before, more);
    return false;
  }
  if (photos.length >= MOST) return false;
  photos.push({ caption: "", by: "", room: "", folder: "", url: "", ...entry });
  return true;
}
// Takes a picture out of the album only. It is not read again from the hotel.
async function removePhoto(photo) {
  if (photo.url) ext.storage.set("removed", [...ext.storage.get("removed", []), photo.id].slice(-MOST));
  photos.remove((each) => each.id === photo.id);
  await dropPicture(photo.id);
}

const cleanName = (name) => String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
function addFolder(name) {
  const clean = cleanName(name);
  if (!clean || folders.find((folder) => folder.name === clean)) return "";
  folders.push({ name: clean });
  return clean;
}
function renameFolder(from, name) {
  const clean = cleanName(name);
  if (!clean || folders.find((folder) => folder.name === clean)) return "";
  folders.update((folder) => folder.name === from, { name: clean });
  photos.update((photo) => photo.folder === from, { folder: clean });
  return clean;
}
function removeFolder(name) {
  folders.remove((folder) => folder.name === name);
  photos.update((photo) => photo.folder === name, { folder: "" });
}

const dayOf = (time) => (time ? new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
// Newest first, in one folder or all, with every word that is searched for.
function search(folder, find) {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  return photos
    .filter((photo) => folder === "*" || photo.folder === folder)
    .filter((photo) => {
      const text = `${photo.caption} ${photo.by} ${photo.room} ${photo.folder} ${KINDS[photo.kind]} ${dayOf(photo.time)}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => b.time - a.time);
}

ext.parts = { ...ext.parts, MOST, KINDS, photos, folders, keepPicture, pictureOf, addPhoto, removePhoto, addFolder, renameFolder, removeFolder, search, dayOf };
