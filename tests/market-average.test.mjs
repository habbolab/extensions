import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const start = (game = {}) => {
  const loaded = load(["market-average/prices.js", "market-average/finder.js", "market-average/watch.js"], { game });
  return { ...loaded, parts: loaded.ext.parts };
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const answer = (category, typeId, lowest = 5, offers = 2) => ({ values: { furniCategoryId: category, furniTypeId: typeId, averagePrice: 7, offerCount: offers, lowestCurrentPrice: lowest, dayOffsets: [-1, -3], averagePrices: [8, 6], soldAmounts: [1, 2] } });
const chair = { category: 1, typeId: 4, name: "Chair", className: "chair" };

test("a price is asked once and kept", async () => {
  const { ext, parts } = start();
  let asked = 0;
  ext.packets.request = async () => (asked++, await settle(2), answer(1, 4));
  const [one, two] = await Promise.all([parts.lookup(chair), parts.lookup(chair)]);
  assert.equal(asked, 1);
  assert.equal(one, two);
  assert.deepEqual(one.days.map(({ day }) => day), [-3, -1]);
  await parts.lookup(chair, true);
  assert.equal(asked, 2);
  await parts.lookup({ ...chair, extra: "5" });
  assert.equal(asked, 3);
});

test("a watched furni gives one note for a price that is low enough", async () => {
  const { ext, parts, toasts } = start({ me: { id: 1 } });
  let lowest = 9;
  let offers = 1;
  ext.packets.request = async () => answer(1, 4, lowest, offers);
  parts.watch(chair);
  parts.watched[0].price = 6;
  const seen = async (price, count = 1) => {
    [lowest, offers] = [price, count];
    await parts.next();
    return toasts.length;
  };
  assert.deepEqual([await seen(9), await seen(3, 0), await seen(6), await seen(6), await seen(5), await seen(9), await seen(5)], [0, 0, 1, 1, 2, 2, 3]);
});

test("no more than fifty furni are watched", () => {
  const { parts } = start();
  for (let typeId = 0; typeId < 60; typeId++) parts.watch({ ...chair, typeId });
  assert.equal(parts.watched.length, 50);
  assert.equal(parts.watch({ ...chair, typeId: 3 }), true);
});

test("only furni that can be sold is counted", () => {
  const sessionDataManager = { getFloorItemData: (id) => ({ tradeable: id !== 2, className: id === 3 ? "nft_x" : "chair" }), getWallItemData: () => ({ tradeable: true, className: "poster" }) };
  const at = (id, typeId) => ({ id, typeId, wall: false, className: "chair", name: "Chair", state: 0 });
  const poster = (id, state) => ({ id, typeId: 9, wall: true, className: "poster", name: "Poster", state });
  const { parts } = start({ engine: { sessionDataManager }, room: { id: 1, furni: [at(1, 1), at(2, 1), at(3, 2), at(4, 3), at(2147418200, 1)], wallItems: [poster(5, 1), poster(6, 2), poster(7, 2)] } });
  assert.deepEqual([...parts.inRoom()].map(({ name, count }) => [name, count].join()), ["Chair,2", "Poster 1,1", "Poster 2,2"]);
});

test("market average describes the marketplace stats", () => {
  const { line } = start().parts;
  assert.equal(line(null), "");
  assert.equal(line({ offerCount: 0, averagePrice: 0 }), "Marketplace: not sold lately");
  assert.equal(line({ offerCount: 2, averagePrice: 0, lowestCurrentPrice: 5 }), "Marketplace: 2 for sale, lowest 5");
  assert.equal(line({ offerCount: 1, averagePrice: 7 }), "Marketplace: 7 on average\n1 for sale");
});

test("the info box never shows the price of the furni looked at before", async () => {
  const shown = [];
  const loaded = load(["market-average/prices.js", "market-average/finder.js"]);
  const asked = [];
  let answerFirst;
  loaded.ext.packets.request = (name, [category, typeId]) => (asked.push([category, typeId]), new Promise((done) => (answerFirst ??= () => done(answer(category, typeId)))));
  loaded.ext.ui.xml = { node: () => "", variable: () => "" };
  loaded.ext.ui.build = () => ({});
  loaded.run("market-average/market-average.js");
  const items = new Map();
  const field = { textHeight: 10, set text(words) { shown.push(words); } };
  items.set("market_text", field).set("market_spacer", {});
  const view = { _infostandElementList: { getListItemByName: (name) => items.get(name) }, updateWindow: () => {} };
  const update = loaded.wraps.get("InfoStandFurniView.update");
  // The client keeps one object and fills it with whatever is looked at.
  const data = { classId: 4, tradeable: true, stuffData: { uniqueSerialNumber: 12 } };
  update.call(view, () => {}, data);
  Object.assign(data, { classId: 5, tradeable: false, stuffData: null });
  update.call(view, () => {}, data);
  answerFirst();
  await settle();
  assert.deepEqual(plain(asked), [[3, 4]]);
  assert.deepEqual(shown.filter(Boolean), []);
});
