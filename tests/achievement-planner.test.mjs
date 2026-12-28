import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => load("achievement-planner/goals.js", { game: { me: { id: 7 } } });
const data = (achievementId, more = {}) => ({ achievementId, badgeId: `ACH_X${achievementId}`, code: "X", category: "social", level: 2, levelCount: 5, finalLevel: false, currentPoints: 1, scoreLimit: 10, scoreAtStartOfLevel: 10, levelRewardPoints: 5, levelRewardPointType: 0, state: 1, displayMethod: 0, ...more });

test("the closest is the one with most of its level done, then the least left", () => {
  const { goalOf, closest } = start().ext.parts;
  const goals = [data(1), data(2, { currentPoints: 9 }), data(3, { displayMethod: 1 }), data(4, { currentPoints: 2, scoreLimit: 20 })].map(goalOf);
  assert.deepEqual(goals.sort(closest).map((goal) => goal.id), [2, 1, 4, 3]);
});

test("archived and wired achievements are not open, and hidden progress stays hidden", () => {
  const { goalOf } = start().ext.parts;
  assert.equal(goalOf(data(1, { state: 2 })).open, false);
  assert.equal(goalOf(data(1, { state: 4 })).open, false);
  assert.equal(goalOf(data(1, { category: "" })).open, false);
  assert.equal(goalOf(data(1, { displayMethod: 1 })).need, null);
  assert.equal(goalOf(data(1, { levelRewardPointType: -1 })).reward, 0);
  assert.equal(goalOf(data(1)).total, 20);
});

test("a single achievement changes the list, and pins are kept per user", () => {
  const { ext, fire, store } = start();
  fire("in", "Achievement", { values: { achievement: data(1) } });
  assert.equal(ext.parts.state.goals, null);
  fire("in", "Achievements", { values: { achievements: [data(1), data(2)] } });
  fire("in", "Achievement", { values: { achievement: data(2, { currentPoints: 7 }) } });
  assert.equal(ext.parts.state.goals.get(2).have, 7);
  ext.parts.pin(2);
  ext.parts.pin(1);
  ext.parts.pin(2);
  assert.deepEqual([...store.get("pins:7")], [1]);
});
