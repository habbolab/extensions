import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const start = (names, options) => load(names.map((name) => `room-look/${name}.js`), options);

test("a colour goes to steps and back", () => {
  const { readHex, toNumber, toHex, hslOf, hexOf, multiply, mix } = start(["colour", "look"]).ext.parts;
  assert.equal(readHex("#ABC"), "#aabbcc");
  assert.equal(readHex(" 2f7396 "), "#2f7396");
  assert.equal(readHex("#12345"), null);
  assert.equal(toHex(toNumber("#00000f")), "#00000f");
  assert.equal(hexOf({ h: 0, s: 100, l: 50 }), "#ff0000");
  assert.equal(hexOf({ h: 240, s: 100, l: 25 }), "#000080");
  assert.deepEqual(plain(hslOf("#808080")), { h: 0, s: 0, l: 50 });
  assert.equal(multiply(0xff8040, 0xffffff), 0xff8040);
  assert.equal(mix(0xffffff, 0x000000, 1), 0);
});

test("the hue of a grey is remembered while it is stepped", () => {
  const { hslOf, hexOf } = start(["colour", "look"]).ext.parts;
  assert.equal(hslOf(hexOf({ h: 200, s: 0, l: 40 })).h, 200);
});

test("only what differs from the real look is kept, and nonsense is dropped", () => {
  const { tidy, isReal } = start(["colour", "look"]).ext.parts;
  assert.deepEqual(plain(tidy({ back: "colour", tint: "room", size: 9000, walls: "gone", tintColour: "red", floor: "301", other: 1 })), { back: "colour", floor: "301" });
  assert.equal(isReal({ strength: 10, x: 5 }), true);
  assert.equal(isReal({ walls: "hidden" }), false);
});

test("a room keeps a look of its own, and Reset gives only that room its real look", () => {
  const game = { room: { id: 7 } };
  const { parts } = start(["colour", "look"], { game }).ext;
  parts.change({ back: "rainbow" });
  parts.setOnlyHere(true);
  parts.change({ floor: "301" });
  assert.equal(parts.lookOf().back, "rainbow");
  assert.equal(parts.lookOf(8).floor, "");
  parts.reset();
  assert.equal(parts.isReal(parts.lookOf()), true);
  assert.equal(parts.lookOf(8).back, "rainbow");
  parts.setOnlyHere(false);
  assert.equal(parts.lookOf().back, "rainbow");
});

test("a changed text follows the hotel and is given back", () => {
  const entries = new Map();
  const manager = { getLocalizationRaw: (key) => entries.get(key) ?? null, getKeys: () => [...entries.keys()] };
  const { ext, wraps } = start(["texts"]);
  const add = (key, text) => (entries.has(key) ? entries.get(key).setValue(text) : entries.set(key, { raw: text, setValue(next) { this.raw = next; } }));
  const load = (key, text) => wraps.get("CoreLocalizationManager.updateLocalization").call(manager, add, key, text);
  const { parts } = ext;
  load("a.save", "Save\nnow");
  parts.setText("a.save", "Keep");
  assert.equal(entries.get("a.save").raw, "Keep");
  load("a.save", "Bewaar");
  assert.equal(entries.get("a.save").raw, "Keep");
  assert.equal(parts.findTexts("keep", false).count, 1);
  parts.resetText("a.save");
  assert.equal(entries.get("a.save").raw, "Bewaar");
  assert.equal(parts.fromLine(parts.toLine("one\ntwo")), "one\ntwo");
});
