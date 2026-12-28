import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const card = () => load("postcard/card.js").ext.parts;

test("a photo fills the card or stays whole", () => {
  const { areaOf, placeOf } = card();
  const area = areaOf("none");
  assert.deepEqual(plain(area), { x: 0, y: 0, width: 900, height: 600 });
  assert.deepEqual(plain(placeOf({ width: 900, height: 900 }, area, "fill")), { x: 0, y: -150, width: 900, height: 900, share: 1 });
  assert.deepEqual(plain(placeOf({ width: 900, height: 900 }, area, "whole")), { x: 150, y: 0, width: 600, height: 600, share: 2 / 3 });
  assert.equal(placeOf({ width: 900, height: 600 }, area, "near").share, 1.7);
  assert.deepEqual(plain(areaOf("snapshot")), { x: 28, y: 28, width: 844, height: 476 });
});

test("a click finds the sticker on top", () => {
  const { stickerAt, boxOf } = card();
  const under = { canvas: { width: 10, height: 20 }, x: 100, y: 100, size: 2 };
  const over = { ...under, x: 108 };
  assert.deepEqual(plain(boxOf(under)), { x: 90, y: 80, width: 20, height: 40 });
  assert.equal(stickerAt([under, over], 100, 100), over);
  assert.equal(stickerAt([under, over], 92, 100), under);
  assert.equal(stickerAt([under, over], 10, 10), null);
});

test("stickers stay on the card and never grow past it", () => {
  const { ext } = load(["postcard/card.js", "postcard/stickers.js"]);
  const { within, nextSize, stickerOf } = ext.parts;
  assert.deepEqual(plain(within(-5, 700)), { x: 0, y: 600 });
  const sticker = stickerOf({ width: 40, height: 90 }, "Muts", 0);
  assert.equal(sticker.size, 2);
  assert.equal(nextSize(sticker), 3);
  assert.equal(nextSize({ ...sticker, size: 5 }), 1);
  assert.equal(nextSize({ canvas: { width: 400, height: 300 }, x: 0, y: 0, size: 2 }), 1);
});

test("furni is searched by name, and only known furni is offered", () => {
  const furni = [{ id: 1, localizedName: "Rubber Duck" }, { id: 2, localizedName: "Chair" }, { id: 3, localizedName: "x_y name" }];
  const engine = { sessionDataManager: { getAllFloorItemDatas: () => furni, getAllWallItemDatas: () => [{ id: 1, localizedName: "Duck poster" }] } };
  const { ext } = load(["postcard/card.js", "postcard/stickers.js"], { game: { engine } });
  assert.deepEqual(plain(ext.parts.choicesOf("all", "duck").map((row) => row.key)), ["w1", "f1"]);
  assert.equal(ext.parts.choicesOf("all", "").length, 3);
});
