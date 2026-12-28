import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const parts = load("timelapse/history.js").ext.parts;
const { record, stateAt, changesBetween, kindOf, fold, built, keep, shrink } = parts;
const plain = (value) => JSON.parse(JSON.stringify(value));
const item = (x, { z = 0, dir = 0, state = 0, type = 7 } = {}) => [type, x, 1, z, dir, state, ""];
const fresh = (base = {}) => ({ base: { ...base }, events: [], from: 0 });

test("placed, moved, turned and removed are written down with their time", () => {
  const history = fresh();
  const shown = {};
  record(history, shown, { 1: item(1) }, 10);
  record(history, shown, { 1: item(2) }, 20);
  record(history, shown, { 1: item(2, { dir: 90 }) }, 30);
  record(history, shown, {}, 40);
  assert.deepEqual(plain(history.events.map(([time]) => time)), [10, 20, 30, 40]);
  const kinds = history.events.map(([, key, after], at) => kindOf(stateAt(history, at)[key], after));
  assert.deepEqual(kinds, ["Placed", "Moved", "Turned", "Removed"]);
  assert.deepEqual(plain(shown), {});
});

test("a new state and a move by a roller are no step, but the end is as the room is", () => {
  const history = fresh({ 1: item(1) });
  const shown = stateAt(history, 0);
  record(history, shown, { 1: item(1, { state: 3 }) }, 10);
  assert.equal(history.events.length, 0);
  assert.equal(history.base[1][5], 3);
  record(history, shown, { 1: item(1, { state: 3 }), 2: item(5) }, 20);
  record(history, shown, { 1: item(1, { state: 3 }), 2: item(6) }, 30, new Set([2]));
  assert.equal(history.events.length, 1);
  assert.equal(stateAt(history, 1)[2][1], 6);
});

test("going from one moment to another gives what to take away and what to put", () => {
  const steps = changesBetween({ 1: item(1), 2: item(2), "-3": item(3) }, { 2: item(4), "-3": item(3) });
  assert.deepEqual(plain(steps), [[1, null], [2, item(4)]]);
});

test("the oldest steps are folded into the start", () => {
  const history = fresh();
  const shown = {};
  for (let at = 1; at <= 10; at++) record(history, shown, { ...shown, [at]: item(at) }, at);
  fold(history, 4);
  assert.equal(history.events.length, 4);
  assert.equal(history.from, 6);
  assert.equal(Object.keys(history.base).length, 6);
  assert.deepEqual(plain(stateAt(history, 4)), plain(shown));
});

test("a room as it stands is built from the floor up", () => {
  const history = built({ 1: item(3, { z: 2 }), 2: item(5), "-4": item(0, { z: 1 }), 3: item(2) });
  assert.deepEqual(plain(history.events.map(([, key]) => key)), [3, 2, -4, 1]);
});

test("old rooms go when there are too many or they take too much", () => {
  const rooms = Array.from({ length: 30 }, (_, at) => ({ key: `room ${at}`, size: 10 }));
  assert.deepEqual(plain(keep(rooms, "new", 10).gone.map(({ key }) => key)), ["room 29"]);
  assert.deepEqual(plain(keep([{ key: "a", size: 900_000 }, { key: "b", size: 500_000 }], "new", 200_000).gone.map(({ key }) => key)), ["b"]);
  const history = fresh();
  for (let at = 0; at < 20_000; at++) history.events.push([at, at % 50, item(at % 30)]);
  assert.ok(shrink(history) <= 500_000);
  assert.ok(history.events.length > 1000);
});
