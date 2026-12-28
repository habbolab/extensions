import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const data = { getFloorItemDataByName: () => ({ tileSizeX: 1, tileSizeY: 1 }) };
const setup = () => load(["sandbox/core.js", "sandbox/plan.js"], { game: { engine: { sessionDataManager: data } } }).ext.parts;
// What comes from the extension is from another realm.
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a new room has a floor and a door beside it", () => {
  const { newPlan, tileCount, heightOf } = setup();
  const plan = newPlan(6, 4);
  assert.equal(tileCount(plan.map), 25);
  assert.equal(heightOf(plan.map, plan.door.x, plan.door.y), 0);
  assert.equal(heightOf(plan.map, 0, 0), null);
});

test("floor is laid and taken by rectangle, in any direction", () => {
  const { newPlan, setTiles, heightOf } = setup();
  const map = setTiles(newPlan(4, 4).map, { x: 12, y: 12 }, { x: 10, y: 11 }, 11);
  assert.equal(heightOf(map, 11, 12), 11);
  assert.equal(heightOf(setTiles(map, { x: 11, y: 12 }, { x: 11, y: 12 }, null), 11, 12), null);
});

test("a furni comes to stand on what is there, and not beside the floor", () => {
  const { newPlan, restOn } = setup();
  const plan = newPlan(4, 4);
  const item = { x: 4, y: 4 };
  assert.equal(restOn(plan, item, () => 1), 0);
  plan.items = [{ id: 1, x: 4, y: 4, z: 0 }, { id: 2, x: 4, y: 4, z: 1.1 }];
  assert.equal(restOn(plan, item, () => 1.1), 2.2);
  assert.equal(restOn(plan, { x: 0, y: 0 }, () => 1), null);
});

test("the file for room tools keeps one empty row and column, and moves the walls along", () => {
  const { newPlan, recordOf, fileOf, planOf } = setup();
  const plan = newPlan(3, 3);
  plan.items = [
    { id: 1, name: "chair*3", wall: false, x: 4, y: 4, z: 0.5, dir: 2, state: 1 },
    { id: 2, name: "poster", wall: true, at: ":w=4,2 l=5,20 r", state: 6 },
  ];
  const record = recordOf(plan, "Neon Arcade");
  assert.deepEqual(plain(record.door), { x: 0, y: 2, dir: 2 });
  assert.equal(record.map.split("\r")[0], "xxxx");
  assert.equal(record.map.split("\r")[2], "0000");
  assert.deepEqual(plain([record.floor[0].x, record.floor[0].y, record.floor[0].state]), [2, 2, "1"]);
  assert.equal(record.wall[0].at, ":w=2,0 l=5,20 r");

  const back = planOf(JSON.parse(fileOf(record)));
  assert.deepEqual(plain(recordOf(back, "Neon Arcade").floor), plain(record.floor));
  assert.deepEqual(plain(recordOf(back, "Neon Arcade").wall), plain(record.wall));
  assert.equal(recordOf(back, "Neon Arcade").map, record.map);
  assert.throws(() => planOf({ format: "room-tools", records: [{ part: true }] }), /No room/);
});

test("undo gives back what was there, and only so far", () => {
  const { history } = setup();
  const past = history();
  for (let at = 0; at < 60; at++) past.keep({ at });
  assert.equal(past.size, 50);
  assert.deepEqual(plain(past.back()), { at: 59 });
});
