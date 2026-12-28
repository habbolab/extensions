import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const { diffOf, rowOf, summaryOf } = load("room-changes/diff.js").ext.parts;
const row = (id, changes = {}) => rowOf({ id, typeId: 1, wall: false, x: 2, y: 3, z: 0, dir: 2, state: "0", ...changes });
const names = { 1: "chair_plasto", 2: "edice", 3: "tile_invisible" };
const classOf = (each) => names[each[1]];
const diff = (before, after) => Array.from(diffOf(before, after, classOf), ({ kind, now, was }) => `${kind} ${(now ?? was)[0]}`);

test("furni added, removed, moved, turned and switched is found", () => {
  const before = [row(1), row(2), row(3), row(4), row(5), row(6)];
  const after = [row(1), row(3, { x: 4 }), row(4, { dir: 4 }), row(5, { state: "1" }), row(6, { z: 1.5 }), row(7)];
  assert.deepEqual(diff(before, after), ["added 7", "removed 2", "moved 3", "moved 4", "state 5", "moved 6"]);
});

test("a wall item and a floor item with one id are two furni", () => assert.deepEqual(diff([row(1)], [row(1), row(1, { wall: true })]), ["added 1"]));

test("dice that show something else are no change", () => assert.deepEqual(diff([row(1, { typeId: 2 })], [row(1, { typeId: 2, state: "4" })]), []));

test("hidden furni is never pointed out", () => assert.deepEqual(diff([row(1, { typeId: 3 })], [row(2, { typeId: 3 })]), []));

test("furni that kept moving while you looked is left alone", () => {
  const busy = rowOf({ id: 1, typeId: 1, x: 5, y: 3, z: 0, dir: 2, state: "0" }, true);
  assert.deepEqual(diff([row(1)], [busy]), []);
  assert.deepEqual(diff([busy], [row(1)]), []);
});

test("Builders Club furni placed again on its spot is no change", () => {
  assert.deepEqual(diff([row(2147418200)], [row(2147418999)]), []);
  assert.deepEqual(diff([row(2147418200)], [row(2147418999, { x: 8 })]), ["added 2147418999", "removed 2147418200"]);
  assert.deepEqual(diff([row(5)], [row(6)]), ["added 6", "removed 5"]);
});

test("the changes are counted in words", () => assert.equal(summaryOf([{ kind: "added" }, { kind: "added" }, { kind: "state" }]), "2 added, 1 switched"));

test("remembered rooms stay under the limit, the longest unvisited dropped first", () => {
  const loaded = load("room-changes/store.js");
  const { keepRoom, readRoom, keptRooms, forgetRoom, forgetAll } = loaded.ext.parts;
  const items = Array.from({ length: 3000 }, (_, at) => row(at));
  for (let id = 1; id <= 20; id++) assert.equal(keepRoom(id, items, id), true);
  const kept = keptRooms();
  assert.ok(kept > 3 && kept < 20);
  assert.equal(readRoom(1), null);
  assert.equal(readRoom(20).items.length, 3000);
  forgetRoom(20);
  assert.equal(keptRooms(), kept - 1);
  assert.equal(keepRoom(21, Array.from({ length: 30_000 }, (_, at) => row(at))), false);
  forgetAll();
  assert.equal(keptRooms(), 0);
  assert.equal(readRoom(19), null);
});
