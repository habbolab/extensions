import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const loaded = load("badge-wardrobe/wardrobe.js", { game: { me: { id: 7 } } });
  loaded.oc.class = () => class {};
  return loaded;
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const fragment = (fragmentNo, totalFragments, codes) => ({ fragmentNo, totalFragments, currentFragment: { getValues: () => codes.map((badgeCode) => ({ badgeCode })) } });

test("badges come in parts, and are whole when all are in", () => {
  const { ext, hear } = start();
  const { state } = ext.parts;
  hear("Badges", fragment(0, 2, ["A"]));
  assert.equal(state.codes, null);
  hear("Badges", fragment(1, 2, ["B"]));
  assert.deepEqual(plain(state.codes), ["A", "B"]);
  hear("HabboAchievementNotification", { data: { badgeCode: "B2", removedBadgeCode: "B" } });
  assert.deepEqual(plain(state.codes), ["B2", "A"]);
});

test("only your own worn badges are taken, in their order", () => {
  const { ext, hear } = start();
  hear("HabboUserBadges", { userId: 8, selectedBadges: [{ badgeIndex: 1, badgeCode: "X" }] });
  assert.equal(ext.parts.state.worn, null);
  hear("HabboUserBadges", { userId: 7, selectedBadges: [{ badgeIndex: 2, badgeCode: "B" }, { badgeIndex: 1, badgeCode: "A" }] });
  assert.deepEqual(plain(ext.parts.state.worn), ["A", "B"]);
});

test("sets are kept for each user, with a name when none is given", () => {
  const { ext, store } = start();
  const { add, change, drop, sets } = ext.parts;
  assert.equal(add("Empty", []), null);
  add("", ["A"]);
  add("  Events  ", ["B"]);
  change(1, { name: "Trade" });
  assert.deepEqual(plain(sets().map(({ id, name }) => [id, name])), [[1, "Trade"], [2, "Events"]]);
  drop(1);
  assert.equal(add("", ["C"]).name, "Set 2");
  assert.ok(store.has("sets:7"));
});
