import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const loaded = load([]);
const { ext } = loaded;
ext.parts = {};
loaded.run("build-guide/steps.js");
const { stepsOf, match } = ext.parts;
const item = (name, x, y, z, dir = 2) => ({ name, x, y, z, dir });
const here = { renamed: (each) => each, height: () => 2 };

test("a section is moved to the tile and its floor, bottom first", () => {
  const record = { area: { x: 10, y: 10 }, base: 0, floor: [item("shelf", 11, 10, 1), item("shelf", 11, 10, 0), item("tile_stackmagic", 10, 10, 0)] };
  assert.deepEqual(Array.from(stepsOf(record, [3, 4], here), ({ x, y, z }) => `${x} ${y} ${z}`), ["4 4 2", "4 4 3"]);
});

test("a furni is ticked off once, and what is off is said", () => {
  const steps = [item("chair", 1, 1, 0), item("chair", 1, 1, 1)];
  const said = (furni) => Array.from(match(steps, furni), ({ done, wrong }) => (done ? "done" : wrong));
  assert.deepEqual(said([item("chair", 1, 1, 0)]), ["done", ""]);
  assert.deepEqual(said([item("chair", 1, 1, 1, 4)]), ["", "Turn it"]);
  assert.deepEqual(said([item("chair", 1, 1, 0.5)]), ["At height 0.5, not 0", ""]);
});
