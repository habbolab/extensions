import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const CLEAR = { kind: "", amount: "normal", light: "" };

test("a room of its own keeps its weather and the rest follow all rooms", () => {
  const { ext } = load("weather/settings.js", { game: { room: { id: 5 } } });
  const { change, setOnlyHere, skyOf, forget, kept } = ext.parts;
  change({ kind: "snow" });
  setOnlyHere(true);
  change({ light: "night" });
  assert.deepEqual(plain(kept.all), { ...CLEAR, kind: "snow" });
  assert.deepEqual(plain(skyOf()), { ...CLEAR, kind: "snow", light: "night" });
  forget(5);
  assert.deepEqual(plain(skyOf()), { ...CLEAR, kind: "snow" });
  change({ kind: "frogs", amount: "much" });
  assert.deepEqual(plain(skyOf()), CLEAR);
});

test("the light follows the clock without a jump", () => {
  const { lightOf } = load("weather/settings.js").ext.parts;
  assert.equal(lightOf("", 3), 0xffffff);
  assert.equal(lightOf("clock", 12), 0xffffff);
  assert.equal(lightOf("clock", 0), lightOf("night", 0));
  assert.equal(lightOf("clock", 23.99), lightOf("clock", 0));
  const red = (hour) => lightOf("clock", hour) >> 16;
  for (let hour = 0.1; hour < 24; hour += 0.1) assert.ok(Math.abs(red(hour) - red(hour - 0.1)) < 12, `at ${hour}`);
});

test("every kind has pictures with something in them, more when it is heavy", () => {
  const { tilesOf, TILE } = load("weather/tiles.js").ext.parts;
  const filled = (kind, amount) => tilesOf(kind, amount).reduce((sum, { pixels }) => sum + pixels.filter((value, at) => at % 4 === 3 && value).length, 0);
  for (const kind of ["rain", "snow", "leaves", "fog", "thunder"]) {
    assert.ok(tilesOf(kind, "normal").every(({ pixels }) => pixels.length === TILE * TILE * 4));
    assert.ok(filled(kind, "light") > 0 && filled(kind, "heavy") > filled(kind, "light"), kind);
  }
});

test("nothing watches the room while the weather is clear", () => {
  const { ext, wraps } = load(["weather/settings.js", "weather/tiles.js", "weather/air.js"], { game: { room: { id: 5 } } });
  assert.equal(wraps.size, 0);
  assert.equal(ext.parts.heard().kind, "");
});
