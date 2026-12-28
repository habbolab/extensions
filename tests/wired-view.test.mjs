import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const FILES = ["core", "room", "wired", "boxes"].map((name) => `wired-view/${name}.js`);
const item = (id, className, x = 1, y = 1) => ({ id, className, x, y, z: 0, dir: 0, wall: false });
const FURNI = [item(1, "wf_trg_says_something"), item(2, "wf_act_show_message"), item(3, "wf_act_toggle_state", 4, 4), item(4, "chair_plasto", 5, 5)];
const start = () => {
  const loaded = load(FILES, { game: { room: { id: 1, furni: FURNI } } });
  return { ...loaded, parts: loaded.ext.parts };
};
const ids = (list) => Array.from(list, ({ id }) => id);

test("the filter gives every box, the picked one or its stack", () => {
  const { parts } = start();
  const items = parts.floor();
  assert.deepEqual(ids(parts.chosen(items, { show: "all", box: 2 })), [1, 2, 3]);
  assert.deepEqual(ids(parts.chosen(items, { show: "box", box: 2 })), [2]);
  assert.deepEqual(ids(parts.chosen(items, { show: "stack", box: 2 })), [1, 2]);
  assert.deepEqual(ids(parts.chosen(items, { show: "box", box: 99 })), [1, 2, 3]);
});

test("only a box counts as fired, and the same one again is counted up", () => {
  const { parts } = start();
  assert.equal(parts.note(4), false);
  for (const id of [1, 2, 2]) assert.equal(parts.note(id), true);
  assert.deepEqual(Array.from(parts.fired, ({ id, times }) => [id, times]), [[2, 2], [1, 1]]);
  for (let at = 0; at < 80; at++) parts.note(at % 2 ? 1 : 3);
  assert.equal(parts.fired.length, 30);
});

test("what was read is not asked again", () => {
  const { parts } = start();
  parts.read.set(1, []);
  parts.silent.add(2);
  assert.deepEqual(Array.from(parts.unread()), [3]);
});
