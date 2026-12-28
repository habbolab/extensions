import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const data = (id, className, more = {}) => ({ id, className: className.split("*")[0], fullName: className, localizedName: more.title ?? className, furniLine: more.line ?? "", tradeable: true });
const start = () => load(["collection/cost.js", "collection/data.js", "collection/achievements.js"]);
const plain = (value) => JSON.parse(JSON.stringify(value));

test("lines and colours leave out what can not be collected", () => {
  const { furniOf, linesOf, coloursOf } = start().ext.parts;
  const furni = furniOf(
    [data(1, "bench*1", { title: "Red Bench", line: "easter_2024" }), data(2, "bench*2", { title: "Blue Bench", line: "easter_2024" }), data(3, "nft_hat", { line: "nft" }), data(4, "nft_cat", { line: "nft" }), data(5, "lamp", { line: "solo" }), data(6, "junk", { title: "junk_1 name", line: "solo" })],
    [data(1, "poster")],
  );
  assert.deepEqual(plain(linesOf(furni).map(({ title, items }) => [title, items.length])), [["Easter 2024", 2]]);
  assert.deepEqual(plain(coloursOf(furni).map(({ title }) => title)), ["Bench"]);
});

test("you have what is in your inventory or is yours in this room", () => {
  const { ownedOf } = start().ext.parts;
  const room = { furni: [{ id: 5, typeId: 2, wall: false, ownerId: 1 }, { id: 6, typeId: 3, wall: false, ownerId: 2 }, { id: 2147418200, typeId: 4, wall: false, ownerId: 1 }], wallItems: [{ id: 7, typeId: 2, wall: true, ownerId: 1 }] };
  assert.deepEqual([...ownedOf(["f 1"], room, 1)].sort(), ["f 1", "f 2", "w 2"]);
});

test("the bill counts only what is missing", () => {
  const { billOf } = start().ext.parts;
  const price = (credits) => ({ cost: { credits, silver: 0, points: {} } });
  const items = ["a", "b", "c", "d"].map((key) => ({ key }));
  const bill = billOf(items, new Set(["a"]), new Map([["a", price(100)], ["b", price(7)], ["c", null]]));
  assert.deepEqual([bill.missing, bill.priced, bill.unsold, bill.unknown, bill.cost.credits], [3, 1, 1, 1, 7]);
});

test("a badge set has one badge for every level, and you have the ones below yours", () => {
  const { setsOf } = start().ext.parts;
  const sets = setsOf([
    { code: "Login", category: "identity", level: 4, levelCount: 10, finalLevel: false },
    { code: "Looks", category: "identity", level: 2, levelCount: 2, finalLevel: true },
    { code: "New", category: "social", level: 1, levelCount: 3, finalLevel: false },
    { code: "Hidden", category: "invisible", level: 1, levelCount: 3 },
  ]);
  assert.deepEqual(plain(sets.map(({ code, have, of }) => [code, have, of])), [["Login", 3, 10], ["Looks", 2, 2], ["New", 0, 3]]);
});
