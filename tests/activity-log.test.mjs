import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const { parts } = load(["activity-log/types.js", "activity-log/search.js"]).ext;
const at = (text) => new Date(text).getTime();
const EVENTS = [
  { at: at("2026-12-01T10:00"), type: "chat", name: "Muts", text: "selling an HC sofa", room: 1 },
  { at: at("2026-12-02T10:00"), type: "shout", name: "Zak", text: "sofa for sale", room: 2 },
  { at: at("2026-12-03T10:00"), type: "traded", name: "Muts", text: "Gave a throne, got nothing", room: 2 },
  { at: at("2026-12-04T10:00"), type: "balance", text: "+5 credits, now 10" },
];
const ROOMS = { 1: "HC Lounge", 2: "Beach" };
const find = (query) => EVENTS.filter((event) => parts.parse(query).matches(event, ROOMS[event.room])).map((event) => EVENTS.indexOf(event));

test("a search has words, fields, dates and what to leave out", () => {
  assert.deepEqual(find(""), [0, 1, 2, 3]);
  assert.deepEqual(find("sofa"), [0, 1]);
  assert.deepEqual(find('"hc sofa"'), [0]);
  assert.deepEqual(find("sofa -from:zak"), [0]);
  assert.deepEqual(find("room:beach"), [1, 2]);
  assert.deepEqual(find("room:1"), [0]);
  assert.deepEqual(find("type:chat"), [0, 1]);
  assert.deepEqual(find("type:traded from:muts"), [2]);
  assert.deepEqual(find("after:2026-12-02"), [2, 3]);
  assert.deepEqual(find("before:2026-12-02"), [0]);
  assert.deepEqual(find("on:2026-12-03"), [2]);
  assert.deepEqual(find("after:tomorrow"), []);
});

test("a spreadsheet does not run what somebody said", () => {
  const [, row] = parts.csv([{ at: at("2026-12-01T10:00"), type: "chat", name: "=1+1", text: 'say "hi"', room: 1 }], (id) => ROOMS[id]).split("\n");
  assert.equal(row, '"2026-12-01","10:00:00","chat","\'=1+1","say ""hi""","HC Lounge","1"');
});

// The recorder with a store that only keeps what it is given.
function recorder({ settings = {} } = {}) {
  const added = [];
  const tables = { people: new Map(), rooms: new Map(), days: new Map() };
  const listeners = {};
  const game = { on: (type, action) => (listeners[type] = action), me: null, room: null };
  const { ext, oc, fire, toasts } = load("activity-log/types.js", { game });
  const store = {
    account: null,
    use: async (next) => (store.account = { balances: {}, ...next }),
    add: (event) => added.push(event),
    has: async (key) => added.some((event) => event.key === key),
    touch: (name, id, fresh) => tables[name].get(id) ?? tables[name].set(id, { id, ...fresh }).get(id),
    person: (id) => tables.people.get(id),
    room: (id) => tables.rooms.get(id),
    trim: async () => 0,
    read: async (id, { after, before, test }) => ({ rows: added.filter((event) => event.at >= after && event.at < before && test(event)) }),
    change: async (event, news) => Object.assign(event, news),
  };
  ext.parts.store = store;
  ext.settings = settings;
  ext.setInterval = () => () => {};
  return { ext, oc, fire, toasts, added, tables, store, game: (type, event) => listeners[type](event) };
}
const started = async (options) => {
  const all = recorder(options);
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const code = ["search.js", "record.js", "chests.js"].map((file) => readFileSync(new URL(`../extensions/activity-log/${file}`, import.meta.url), "utf8"));
  for (const each of code) runInNewContext(`(function () {\n${each}\n})();`, { oc: all.oc, console });
  all.fire("in", "UserObject", { values: { id: 1, name: "Muts", figure: "hd-180-1" } });
  await settle();
  return all;
};
const user = (index, id, name, more) => ({ index, id, name, kind: "user", figure: "hd-180-1", motto: "", ...more });
const said = ({ added }) => added.map(({ type, name, text }) => [type, name, text].filter(Boolean).join(" "));

test("who is there already did not come in, and time together is counted", async () => {
  const all = await started();
  all.game("roomEnter", { id: 5 });
  const first = { values: {} };
  all.game("userJoin", { user: user(2, 20, "Zak"), message: first });
  all.game("userJoin", { user: user(0, 1, "Muts"), message: first });
  all.game("userJoin", { user: user(3, 30, "Noor"), message: { values: {} } });
  all.game("userLeave", { index: 2 });
  assert.deepEqual(said(all), ["enter", "here Zak", "join Noor", "leave Zak"]);
  assert.equal(all.tables.people.get("user:20").visits, 1);
  assert.equal(all.tables.people.get("user:20").rooms[5], 1);
});

test("a message is kept once, and one of your own goes with who it is for", async () => {
  const all = await started();
  const message = { chatId: 20, senderId: 1, senderName: "Muts", messageText: "hi", messageId: "a" };
  all.fire("in", "FriendListFragment", { values: { friendFragment: [{ id: 20, name: "Zak", online: true }] } });
  all.fire("in", "NewConsole", { values: message });
  all.fire("in", "NewConsole", { values: message });
  await settle();
  assert.deepEqual(said(all), ["message Zak hi"]);
  assert.equal(all.added[0].own, true);
  assert.equal(all.added[0].peer, 20);
});

test("money is a change from what it was, and the first amount is none", async () => {
  const all = await started();
  for (const balance of [100, 100, 80]) all.fire("in", "CreditBalance", { values: { balance } });
  assert.deepEqual(said(all), ["balance -20 credits, now 80"]);
});

test("a trade says what both sides gave", async () => {
  const all = await started();
  all.fire("in", "TradingOpen", { values: { userID: 1, otherUserID: 20 } });
  all.fire("in", "TradingItemList", {
    values: { firstUserID: 20, firstUserItemArray: [], firstUserNumCredits: 50, secondUserID: 1, secondUserItemArray: [{ itemTypeId: 7, itemType: "S" }, { itemTypeId: 7, itemType: "S" }], secondUserNumCredits: 0 },
  });
  all.fire("in", "TradingCompleted", {});
  all.fire("in", "TradingClose", { values: {} });
  assert.deepEqual(said(all), ["trade", "traded Gave 2 furni 7, got 50 credits in furni"]);
});

test("an alert is for what others say and for who shows up", async () => {
  const all = await started({ settings: { toasts: true } });
  all.ext.parts.record.state.alerts = [{ kind: "word", text: "sofa" }, { kind: "person", text: "zak" }];
  all.game("roomEnter", { id: 5 });
  const first = { values: {} };
  all.game("userJoin", { user: user(0, 1, "Muts"), message: first });
  all.game("userJoin", { user: user(2, 20, "Zak"), message: { values: {} } });
  const say = (index, text) => all.game("message", { type: "chat", text, message: { values: { userId: index } } });
  say(2, "hello");
  say(2, "a SOFA");
  say(0, "my sofa");
  assert.deepEqual(all.added.map(({ alert }) => alert ?? "").filter(Boolean), ["zak", "sofa"]);
  assert.equal(all.toasts.length, 2);
});

const chest = (count) => ({ getValue: (key) => ({ contents_count: String(count), chest_name: "Till" })[key] ?? null });
const number = (all, count) => all.fire("in", "ObjectDataUpdate", { values: { id: 9, data: chest(count) } });
const transaction = (id, userId, userName, more) => ({ transactionId: id, flatId: 5, userId, userName, timestamp: Date.now(), depositFurniCount: 0, withdrawFurniCount: 0, depositCoinsCount: 0, withdrawCoinsCount: 0, ...more });
const logs = (all, ...list) => all.fire("in", "WiredTransactionLogList", { values: { logs: { logListType: 0, logListId: 9, logs: list } } });

test("a chest that changes is told once, with what it was while it is open", async () => {
  const all = await started();
  number(all, 10);
  number(all, 13);
  await settle(20);
  all.fire("in", "ItemsChestContentsChunk", { values: { chestId: 9, fragmentNo: 0, totalFragments: 1, storageChunk: [{ inventoryId: 1, type: { typeId: 7 } }, { inventoryId: 2, type: { typeId: 7 } }] } });
  all.fire("in", "ItemsChestContentsUpdated", { values: { chestId: 9, removedIds: [1, 2], addedStorage: [] } });
  number(all, 11);
  await settle(20);
  assert.deepEqual(said(all), ["chestin 3 furni, Till", "chest 2 furni in Till", "chestout 2 furni 7, Till"]);
});

test("the list of a chest says who it was, and adds what was missed once", async () => {
  const all = await started();
  number(all, 10);
  number(all, 13);
  await settle(20);
  const list = [transaction(1, 20, "Zak", { depositFurniCount: 3 }), transaction(2, 30, "Noor", { withdrawCoinsCount: 5 })];
  logs(all, ...list);
  logs(all, ...list);
  await settle(20);
  assert.deepEqual(said(all), ["chestin Zak 3 furni, Till", "chestout Noor 5 credits, Till"]);
  assert.equal(all.added[0].who, "user:20");
});

test("with recording off nothing about people, rooms or days is kept", async () => {
  const all = await started();
  all.ext.parts.record.state.on = false;
  all.game("roomEnter", { id: 5 });
  all.game("userJoin", { user: user(0, 1, "Muts"), message: { values: {} } });
  all.game("userJoin", { user: user(2, 20, "Zak", { motto: "hello" }), message: { values: {} } });
  all.game("message", { type: "chat", text: "hi", message: { values: { userId: 2 } } });
  all.fire("in", "UserChange", { values: { id: 2, figure: "hd-190-1", customInfo: "new" } });
  all.fire("in", "FriendListFragment", { values: { friendFragment: [{ id: 30, name: "Noor", online: true }] } });
  all.fire("in", "NewConsole", { values: { chatId: 30, senderId: 30, senderName: "Noor", messageText: "psst" } });
  all.fire("in", "GetGuestRoomResult", { values: { data: { flatId: 5, roomName: "Lounge" } } });
  for (const balance of [100, 80]) all.fire("in", "CreditBalance", { values: { balance } });
  all.game("userLeave", { index: 2 });
  all.game("roomEnter", { id: 6 });
  await settle();
  assert.deepEqual(all.added, []);
  assert.deepEqual(Object.values(all.tables).map((table) => table.size), [0, 0, 0]);
});

// The store with a database that has nothing in it.
async function emptyStore() {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const request = (result) => {
    const made = { result };
    queueMicrotask(() => made.onsuccess?.({ target: made }));
    return made;
  };
  const table = { get: () => request(undefined), getAll: () => request([]) };
  const indexedDB = { open: () => request({ transaction: () => ({ objectStore: () => table }) }) };
  const ext = { parts: { dateOf: parts.dateOf }, setTimeout: () => () => {}, own: (fn) => fn, listen: () => {}, fail: () => {} };
  const IDBKeyRange = { bound: () => null };
  runInNewContext(readFileSync(new URL("../extensions/activity-log/store.js", import.meta.url), "utf8"), { oc: { extension: () => ext }, indexedDB, IDBKeyRange, window: {} });
  await ext.parts.store.use({ id: "hhus:1" });
  return ext.parts.store;
}

test("a row that was begun with less gets the rest when it is used again", async () => {
  const store = await emptyStore();
  store.touch("days", parts.dateOf(Date.now()), {});
  store.add({ at: Date.now(), type: "chat" });
  const day = store.touch("days", parts.dateOf(Date.now()), {});
  assert.equal(day.types.chat, 1);
  store.touch("people", "user:2", {}).time = 5;
  assert.equal(store.touch("people", "user:2", { visits: 0, time: 0 }).visits, 0);
  assert.equal(store.person("user:2").time, 5);
});
