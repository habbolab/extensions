import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const parts = () => load("dollhouse/mirror.js").ext.parts;

const model = (values = {}) => ({ _updateID: 0, _numberMap: new Map(Object.entries(values)), _stringMap: new Map(), _objectMap: new Map(), _numberArrayMap: new Map(), _stringArrayMap: new Map() });
const thing = (sprites) => ({ getVisualization: () => ({ spriteCount: sprites.length, getSprite: (at) => sprites[at] }) });

test("a copied model says the same, and only counts as changed when it is", () => {
  const { copyModel } = parts();
  const [from, to] = [model({ alpha: 0 }), model({ alpha: 1, old: 2 })];
  copyModel(from, to);
  assert.deepEqual([...to._numberMap], [["alpha", 0]]);
  assert.equal(to._updateID, 1);
  copyModel(from, to);
  assert.equal(to._updateID, 1);
});

test("what your screen does not draw is not shown", () => {
  const { isShown } = parts();
  assert.equal(isShown(thing([{ visible: true, alpha: 255, asset: {} }])), true);
  assert.equal(isShown(thing([{ visible: false, alpha: 255, asset: {} }, { visible: true, alpha: 0, asset: {} }, { visible: true, alpha: 255 }])), false);
  assert.equal(isShown(thing([])), false);
  assert.equal(isShown({ getVisualization: () => null }), false);
});

test("wall items show on the walls turned towards you", () => {
  const { onBackWall } = parts();
  const shown = (turn) => [90, 180, 270, 0].filter((direction) => onBackWall(direction, turn));
  assert.deepEqual([0, 1, 2, 3].map(shown), [[90, 180], [180, 270], [270, 0], [90, 0]]);
});
