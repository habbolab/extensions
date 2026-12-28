import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const loopOf = (marks, ...rest) => Array.from(load(["furni-studio/capture.js", "furni-studio/render.js"]).ext.parts.loopOf(marks, ...rest));
const repeat = (part, length) => Array.from({ length }, (_, at) => part[at % part.length]);

test("furni that does not move is one picture", () => assert.deepEqual(loopOf(repeat(["a"], 40), 20), [0, 1]));

test("an animation is cut to what repeats", () => {
  assert.deepEqual(loopOf(repeat(["a", "a", "b", "c"], 60), 20), [0, 4]);
  assert.deepEqual(loopOf(["x", "y", ...repeat(["a", "b", "c"], 60)], 20), [2, 3]);
});

test("what plays once is shown from the start and held a moment", () => assert.deepEqual(loopOf(["a", "b", "c", ...repeat(["d"], 50)], 20, 100, 5), [0, 8]));

test("what never repeats is cut off", () => assert.deepEqual(loopOf(Array.from({ length: 60 }, (_, at) => String(at)), 20, 30), [0, 30]));

test("a see through GIF writes every frame whole and clears it after", () => {
  const { gifOf } = load("furni-studio/gif.js").ext.parts;
  const gif = gifOf(2, 1, { clear: true });
  gif.add(Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 0, 0]), 0);
  gif.add(Uint8ClampedArray.from([0, 0, 0, 0, 255, 0, 0, 255]), 100);
  const bytes = Array.from(gif.end(200)).flatMap((part) => Array.from(part));
  const controls = bytes.flatMap((byte, at) => (byte === 0x21 && bytes[at + 1] === 0xf9 ? [at] : []));
  assert.equal(controls.length, 2);
  for (const at of controls) {
    assert.equal(bytes[at + 3], 0x09);
    assert.deepEqual(bytes.slice(at + 9, at + 17), [0, 0, 0, 0, 2, 0, 1, 0]);
  }
});
