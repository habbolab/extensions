import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const parts = {};
const ext = { parts };
for (const file of ["cost.js", "logic.js"]) new Function("oc", readFileSync(new URL(`../extensions/room-planner/${file}`, import.meta.url), "utf8"))({ extension: () => ext });
const { stackHeights, tally, totals, costText } = ext.parts;

const floor = () => 0;
const sold = (credits, count = 1, points = {}) => ({ count, cost: { credits, silver: 0, points } });

test("planned furni stands on what was put down before it", () => {
  const table = { tiles: [[1, 1], [2, 1]], size: 1 };
  const lamp = { tiles: [[2, 1]], size: 0.5 };
  const plant = { tiles: [[5, 5]], size: 1 };
  assert.deepEqual(stackHeights([table, lamp, lamp, plant], floor), [0, 1, 1.5, 0]);
});

test("a furni over two heights stands on the higher one", () => {
  assert.deepEqual(stackHeights([{ tiles: [[1, 1], [2, 1]], size: 1 }], (x) => (x === 2 ? 2 : 0)), [2]);
});

test("what you have is taken off what has to be bought", () => {
  const items = [{ name: "chair" }, { name: "chair" }, { name: "chair" }, { name: "rare" }];
  const rows = tally(items, ({ name }) => (name === "chair" ? 1 : 0), ({ name }) => (name === "chair" ? sold(3) : null));
  assert.deepEqual(rows.map(({ name, need, have, buy, unsold }) => [name, need, have, buy, unsold]), [["chair", 3, 1, 2, 0], ["rare", 1, 0, 0, 1]]);
  const sum = totals(rows);
  assert.equal(sum.cost.credits, 6);
  assert.deepEqual([sum.have, sum.buy, sum.unsold, sum.unknown], [1, 2, 1, 0]);
});

test("offers of more than one are bought whole", () => {
  const [row] = tally([{ name: "block" }, { name: "block" }, { name: "block" }], () => 0, () => sold(5, 2, { 5: 1 }));
  assert.equal(row.packs, 2);
  assert.equal(costText(row.cost), "10 credits, 2 diamonds");
});

test("owning more than needed buys nothing, and a price not known is counted", () => {
  const owned = tally([{ name: "chair" }], () => 9, () => sold(3));
  assert.equal(costText(totals(owned).cost), "0 credits");
  assert.equal(totals(tally([{ name: "new" }], () => 0, () => undefined)).unknown, 1);
});

test("wall and floor furni of one name are two kinds", () => {
  assert.equal(tally([{ name: "a" }, { name: "a", wall: true }], () => 0, () => null).length, 2);
});
