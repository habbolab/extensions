import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const FURNI = { 1: ["throne", "Throne"], 2: ["CF_50_goldbar", "Gold Bar"], 3: ["lamp", "Lamp"] };
const session = {
  getFloorItemData: (id) => FURNI[id] && { className: FURNI[id][0], localizedName: FURNI[id][1] },
  getWallItemData: () => null,
};
const describe = (wall, id) => session.getFloorItemData(id) && { className: FURNI[id][0], name: FURNI[id][1] };
const item = (itemTypeId, serial = 0, state = "") => ({ itemType: "S", itemTypeId, stuffData: { uniqueSerialNumber: serial, getLegacyString: () => state } });
const plain = (value) => JSON.parse(JSON.stringify(value));
const parts = () => load(["trade-value/prices.js", "trade-value/value.js"]).ext.parts;
const shown = (lines, words) => plain(lines.map(words));

test("an offer is counted by kind, and credit furni only once", () => {
  const { offerOf, words } = parts();
  const items = [item(1), item(1), item(2), item(1, 7)];
  assert.deepEqual(shown(offerOf({ items, credits: 50 }, describe), words), ["50 credits", "Throne x2", "Throne #7"]);
  assert.deepEqual(shown(offerOf({ items: [item(2), item(2)] }, describe), words), ["100 credits"]);
});

test("a total says what it does not know yet and what nobody knows", () => {
  const { offerOf, totalOf } = parts();
  const lines = offerOf({ items: [item(1), item(1), item(3)], credits: 5 }, describe);
  assert.deepEqual(plain(totalOf(lines, (line) => (line.market.typeId === 1 ? 10 : null))), { value: 25, unpriced: 1, pending: 0 });
  assert.deepEqual(plain(totalOf(lines, () => undefined)), { value: 5, unpriced: 0, pending: 2 });
});

test("taking out or swapping is remembered until it is seen", () => {
  const { offerOf, watcher, words } = parts();
  const offer = (items, credits = 0) => offerOf({ items, credits }, describe);
  const watch = watcher();
  const report = () => {
    const { gone, came } = watch.changes();
    return [shown(gone, words), shown(came, words)];
  };
  assert.equal(watch.update(offer([item(1, 3)], 50)), false);
  assert.equal(watch.update(offer([item(1, 3), item(3)], 50)), false);
  assert.equal(watch.changes(), null);
  assert.equal(watch.update(offer([item(1, 900), item(3)], 50)), true);
  assert.deepEqual(report(), [["Throne #3"], ["Throne #900"]]);
  assert.equal(watch.update(offer([item(1, 3), item(3)], 20)), true);
  assert.deepEqual(report(), [["30 credits", "Throne #900"], []]);
  watch.update(offer([item(1, 3), item(1, 900), item(3)], 50));
  assert.deepEqual(report(), [[], ["Throne #900"]]);
  watch.seen();
  assert.equal(watch.changes(), null);
});

test("a finished trade is kept, a closed one is not, and nothing is sent to the trade", async () => {
  const room = { users: [{ id: 2, name: "Noor", figure: "hd" }] };
  const engine = { sessionDataManager: session };
  const run = load(["trade-value/prices.js", "trade-value/value.js", "trade-value/trade.js"], { game: { me: { id: 1 }, room, engine } });
  const { trade, history } = run.ext.parts;
  const trading = (finish) => {
    run.fire("in", "TradingOpen", { values: { userID: 2, otherUserID: 1 } });
    run.fire("in", "TradingItemList", { values: { firstUserID: 2, firstUserItemArray: [item(3)], firstUserNumCredits: 0, secondUserID: 1, secondUserItemArray: [item(1)], secondUserNumCredits: 0 } });
    run.fire("in", finish, { values: {} });
  };
  trading("TradingClose");
  assert.equal(history.length, 0);
  trading("TradingCompleted");
  await settle();
  assert.deepEqual([trade.open, trade.name], [false, "Noor"]);
  assert.deepEqual(plain(history.map(({ id, gave, got }) => [id, gave, got])), [[2, ["Throne"], ["Lamp"]]]);
  assert.deepEqual(run.sent, []);
});

test("one asking price is not a value, and a numbered furni is asked about by itself", async () => {
  const engine = { sessionDataManager: session };
  const run = load(["trade-value/prices.js", "trade-value/value.js", "trade-value/trade.js"], { game: { me: { id: 1 }, room: { users: [] }, engine } });
  const asked = [];
  run.ext.packets.request = async (name, [category, typeId]) => {
    asked.push([category, typeId]);
    return { values: { furniCategoryId: category, furniTypeId: typeId, averagePrice: 0, offerCount: 1, lowestCurrentPrice: 9999, dayOffsets: [], averagePrices: [], soldAmounts: [] } };
  };
  run.fire("in", "TradingOpen", { values: { userID: 2, otherUserID: 1 } });
  run.fire("in", "TradingItemList", { values: { firstUserID: 2, firstUserItemArray: [item(3), item(1, 7)], firstUserNumCredits: 0, secondUserID: 1, secondUserItemArray: [], secondUserNumCredits: 0 } });
  await settle(50);
  assert.deepEqual(plain(asked), [[1, 3], [3, 1]]);
  assert.deepEqual(plain(run.ext.parts.totals().theirs), { value: 0, unpriced: 2, pending: 0 });
});
