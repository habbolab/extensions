import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const loaded = load("shop-ledger/ledger.js", { game: { me: { id: 1 }, room: { id: 100, isOwner: true, furni: [] }, watch: () => () => {} } });
  loaded.oc.class = () => undefined;
  return loaded;
};
// [time, buyer id, buyer, kind, coins in, coins out, furni in, furni out]
const row = (more = {}) => {
  const { at = 10, user = 2, kind = 1, wc = 0, dc = 0, df = 0, wf = 1 } = more;
  return [at, user, "Noor", kind, dc, wc, df, wf];
};
const info = (transactionId, more = {}) => ({ transactionId, flatId: 100, transactionType: 1, userId: 2, userName: "Noor", timestamp: 1_700_000_000, depositCoinsCount: 10, withdrawCoinsCount: 0, depositFurniCount: 0, withdrawFurniCount: 2, ...more });

test("a sale is somebody else getting furni and giving something for it", () => {
  const { saleOf } = start().ext.parts;
  assert.equal(saleOf(row({ dc: 10, wc: 4 }), 1).credits, 6);
  assert.equal(saleOf(row({ df: 1 }), 1).credits, 0);
  assert.equal(saleOf(row({ dc: 10, user: 1 }), 1), null);
  assert.equal(saleOf(row({ dc: 10, kind: 0 }), 1), null);
  assert.equal(saleOf(row(), 1), null);
  assert.equal(saleOf(row({ dc: 10, wf: 0 }), 1), null);
});

test("what you look up yourself counts, once, and only in your own room", () => {
  const { ext, fire } = start();
  const logs = (list) => ({ values: { logs: { logListType: 1, currentPage: 1, totalLogs: list.length, logs: list } } });
  fire("in", "WiredTransactionLogList", logs([info(1), info(2, { flatId: 101 })]));
  const message = fire("in", "WiredTransactionLogList", logs([info(1)]));
  assert.equal(message.blocked, false);
  const { rooms, salesOf, totalsOf } = ext.parts;
  assert.deepEqual(Object.keys(rooms()), ["100"]);
  const sales = salesOf(rooms()[100], 1);
  assert.equal(sales[0].at, 1_700_000_000_000);
  assert.equal(JSON.stringify(totalsOf(sales)), '{"sales":1,"furni":2,"credits":10}');
});

test("the oldest go when there is too much to keep", () => {
  const { trimmed } = start().ext.parts;
  const rooms = { 1: { tx: { a: row({ at: 1 }), b: row({ at: 3 }) } }, 2: { tx: { c: row({ at: 2 }) } } };
  trimmed(rooms, 2);
  assert.deepEqual([Object.keys(rooms[1].tx), Object.keys(rooms[2].tx)].map((keys) => keys.join()), ["b", "c"]);
});
