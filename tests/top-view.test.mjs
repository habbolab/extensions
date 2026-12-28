import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const loaded = load([]);
const floor = new Map();
loaded.ext.parts = { room: { floor }, sizeOf: () => [1, 1], directions: () => [], plan: () => [], checkPlan: () => {} };
loaded.run("top-view/targets.js");
const { aligned, turned, nextDir } = loaded.ext.parts;

const put = (...items) => {
  floor.clear();
  for (const item of items) floor.set(item.id, item);
  return items;
};
const chair = (id, x, y, z = 0) => ({ id, name: "chair", x, y, z, dir: 2 });

test("aligning only gives the furni that has to move", () => {
  const items = put(chair(1, 3, 2), chair(2, 5, 4, 1));
  assert.deepEqual(Array.from(aligned(items, "left"), ({ id, x, y }) => `${id} ${x} ${y}`), ["2 3 4"]);
  assert.deepEqual(Array.from(aligned(items, "bottom"), ({ id, x, y }) => `${id} ${x} ${y}`), ["1 3 4"]);
  assert.deepEqual(Array.from(aligned(items, "height"), ({ id, z }) => `${id} ${z}`), ["2 0"]);
});

test("a turn goes to the next side the furni has", () => {
  assert.equal(nextDir({ dir: 2 }, [0, 2, 4, 6]), 4);
  assert.equal(nextDir({ dir: 6 }, [0, 2, 4, 6]), 0);
  assert.equal(nextDir({ dir: 4 }, [2, 4]), 2);
  assert.equal(turned(put(chair(1, 1, 1)))[0].dir, 4);
});
