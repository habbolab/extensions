import { test } from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const BASE = "http://pictures.example/";
const plain = (value) => JSON.parse(JSON.stringify(value));
function album({ photos = [] } = {}) {
  const engine = { getProperty: () => BASE, sessionDataManager: { getWallItemData: () => ({ className: "external_image_wallitem_poster_small" }) } };
  const loaded = load(["photo-album/here.js", "photo-album/store.js", "photo-album/sources.js"], { game: { engine, room: { id: 1 } }, storage: {} });
  loaded.context.URL = URL;
  loaded.context.indexedDB = { open: () => { throw new Error("no database here"); } };
  for (const photo of photos) loaded.ext.parts.addPhoto(photo);
  return loaded;
}

test("a photo furni says where its picture is, who made it and when", () => {
  const { readPhoto } = album().ext.parts;
  const text = JSON.stringify({ w: "a/b.png", n: "Muts", s: 1, t: 1000, m: "Hi" });
  assert.deepEqual(plain(readPhoto(text, "external_image_wallitem_poster_small", "https://p/")), { url: "https://p/a/b.png", by: "Muts", byId: 1, time: 1000, caption: "Hi" });
  assert.equal(readPhoto(JSON.stringify({ url: "c" }), "external_image_wallitem_photo", "https://p/").url, "https://p/postcards/selfie/c.png");
  assert.equal(readPhoto(JSON.stringify({ w: "http://q/d.png" }), "x", "").url, "https://q/d.png");
  assert.equal(readPhoto("5", "x", ""), null);
  assert.equal(readPhoto("not json", "x", ""), null);
});

test("only pictures of the hotel are fetched, over https", () => {
  const { isHotel, idOf } = album().ext.parts;
  assert.equal(isHotel("https://pictures.example/a.png"), true);
  assert.equal(isHotel("https://www.habbo.nl/a.png"), true);
  assert.equal(isHotel("https://pictures.example.evil.net/a.png"), false);
  assert.equal(isHotel("http://pictures.example/a.png"), false);
  assert.equal(isHotel("https://nothabbo.com/a.png"), false);
  assert.equal(idOf("http://pictures.example/p/1_small.png"), idOf("https://other.example/p/1.png"));
});

test("the camera adds what it takes, and says when it is bought", () => {
  const { ext, fire } = album();
  fire("in", "CameraStorageUrl", { values: { url: "purchased/9.png" } });
  fire("in", "CameraPurchaseOK");
  assert.equal(ext.parts.photos.length, 1);
  assert.equal(ext.parts.photos[0].url, "https://pictures.example/purchased/9.png");
  assert.equal(ext.parts.photos[0].kind, "bought");
  ext.parts.addPhoto({ id: "purchased/9", url: ext.parts.photos[0].url, kind: "item", time: 5 });
  assert.equal(ext.parts.photos[0].kind, "bought");
});

test("folders keep their photos through a new name, and lose none when deleted", () => {
  const { addFolder, renameFolder, removeFolder, search, photos } = album({ photos: [{ id: "a", kind: "snap", time: 2, room: "Neon Arcade", folder: "" }, { id: "b", kind: "item", time: 3, by: "Noor" }] }).ext.parts;
  assert.equal(addFolder("  Summer  "), "Summer");
  assert.equal(addFolder("Summer"), "");
  photos[0].folder = "Summer";
  assert.equal(renameFolder("Summer", "Pool"), "Pool");
  assert.deepEqual(plain(search("Pool", "").map((photo) => photo.id)), ["a"]);
  assert.deepEqual(plain(search("*", "").map((photo) => photo.id)), ["b", "a"]);
  assert.deepEqual(plain(search("*", "neon pool").map((photo) => photo.id)), ["a"]);
  removeFolder("Pool");
  assert.equal(search("*", "").length, 2);
  assert.equal(photos[0].folder, "");
});

test("a removed photo of the hotel is not read again, unless the camera makes it", async () => {
  const { ext } = album({ photos: [{ id: "a", url: "https://pictures.example/a.png", kind: "item", time: 1 }] });
  const { removePhoto, addPhoto, photos } = ext.parts;
  await removePhoto(photos[0]).catch(() => {});
  await settle();
  assert.equal(photos.length, 0);
  assert.equal(addPhoto({ id: "a", url: "u", kind: "item", time: 1 }), false);
  assert.equal(addPhoto({ id: "a", url: "u", kind: "camera", time: 1 }, { again: true }), true);
});
