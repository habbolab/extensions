import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const parts = () => load("avatar-studio/avatar.js").ext.parts;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a pose gives the actions in the order the room adds them", () => {
  const { actionsOf } = parts();
  assert.deepEqual(plain(actionsOf({})), [["posture", "std"]]);
  assert.deepEqual(plain(actionsOf({ posture: "sit", gesture: "sml", sign: 0, hand: 2, action: "drink", effect: 4 })),
    [["posture", "sit"], ["gest", "sml"], ["sign", 0], ["cri", 2], ["usei", 2], ["fx", 4]]);
  assert.deepEqual(plain(actionsOf({ action: "jump" })).at(-1), ["dance", 2]);
  assert.deepEqual(plain(actionsOf({ action: "67" })).at(-1), ["dance", "sixseven"]);
  assert.deepEqual(plain(actionsOf({ action: "drink" })), [["posture", "std"]]);
});

test("sitting and lying only go the ways they can", () => {
  const { facing } = parts();
  assert.equal(facing("sit", 3), 2);
  assert.equal(facing("lay", 0), 4);
  assert.equal(facing("lay", 5), 2);
  assert.equal(facing("std", 5), 5);
});

test("a loop holds whole dances and ends where it starts again", () => {
  const { loopOf, periodOf } = parts();
  assert.equal(loopOf(1, false), 1);
  assert.equal(loopOf(6, true), 12);
  assert.equal(loopOf(500, true), 96);
  assert.equal(periodOf(["a", "a", "a", "a"]), 1);
  assert.equal(periodOf(["a", "b", "a", "b"]), 2);
  assert.equal(periodOf(["a", "b", "c"]), 3);
});

test("added light loses its black", () => {
  const { glow } = parts();
  assert.deepEqual(plain(Array.from(glow(Uint8ClampedArray.from([0, 0, 0, 255, 100, 50, 0, 255])))), [0, 0, 0, 0, 255, 128, 0, 100]);
});

test("a see through gif clears the frame before", () => {
  const { gifOf } = load("avatar-studio/gif.js").ext.parts;
  const gif = gifOf(2, 1, { clear: true });
  gif.add(Uint8Array.from([255, 0, 0, 255, 0, 0, 0, 0]), 0);
  gif.add(Uint8Array.from([0, 0, 0, 0, 255, 0, 0, 255]), 100);
  const bytes = Buffer.concat(gif.end(200).map((part) => Buffer.from(part)));
  let frames = 0;
  for (let at = 0; at < bytes.length - 3; at++) if (bytes[at] === 0x21 && bytes[at + 1] === 0xf9 && bytes[at + 2] === 4) {
    assert.equal(bytes[at + 3], 0x09);
    frames++;
  }
  assert.equal(frames, 2);
});
