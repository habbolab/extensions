import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const { soundOf, place, blend } = load("room-sound/sources.js").ext.parts;

test("fire and running water only sound when they are on, ponds always", () => {
  assert.equal(soundOf({ className: "fireplace_polyfon", state: 0 }), "");
  assert.equal(soundOf({ className: "fireplace_polyfon", state: 1 }), "fire");
  assert.equal(soundOf({ className: "campfire", state: "1" }), "fire");
  assert.equal(soundOf({ className: "rare_fountain*1", state: 0 }), "");
  assert.equal(soundOf({ className: "rare_fountain*1", state: 1 }), "water");
  assert.equal(soundOf({ className: "bw_water_1", state: 0 }), "water");
  for (const className of ["clothing_firehelm", "prizetrophy_nurture*1", "chair_plasto", "fireworks_01", "sofa_polyfon"]) assert.equal(soundOf({ className, state: 1 }), "", className);
});

test("sound comes from its side of the screen and is softer further away", () => {
  const middle = place(500, 400, 1000, 800);
  const left = place(100, 400, 1000, 800);
  const far = place(5000, 400, 1000, 800);
  assert.equal(middle.pan, 0);
  assert.ok(left.pan < 0 && left.gain < middle.gain);
  assert.equal(far.pan, 1);
  assert.ok(far.gain > 0 && far.gain < left.gain);
});

test("many of a kind are one sound, a bit louder", () => {
  assert.equal(blend([]).gain, 0);
  const one = { gain: 0.5, pan: -1 };
  assert.ok(blend([one, one]).gain > 0.5);
  assert.ok(blend(Array(50).fill(one)).gain <= 1.4);
  assert.equal(blend([one, { gain: 0.5, pan: 1 }]).pan, 0);
});
