import { test } from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const composer = (name) => new (class {
  static {
    Object.defineProperty(this, "name", { value: name });
  }
})();

test("mod tools let the moderation window send only what the allowlist names", () => {
  const mod = load("mod-tools/mod-tools.js");
  const sent = [];
  const connection = mod.wraps.get("ModerationManager.connection").call({}, () => ({ send: (message) => sent.push(message.constructor.name), id: 7 }));
  const allowed = ["GetModeratorRoomInfoMessageComposer", "GetRoomChatlogMessageComposer", "GetUserChatlogMessageComposer", "GetRoomVisitsMessageComposer", "GetModeratorUserInfoMessageComposer", "VisitUserMessageComposer"];
  const blocked = [
    "ModBanMessageComposer", "ModKickMessageComposer", "ModAlertMessageComposer", "ModMessageMessageComposer", "ModMuteMessageComposer", "ModTradingLockMessageComposer",
    "ModToolSanctionComposer", "ModeratorActionMessageComposer", "ModerateRoomMessageComposer", "ModerateMessageMessageComposer", "ModerateThreadMessageComposer",
    "GetCfhChatlogMessageComposer", "PickIssuesMessageComposer", "ReleaseIssuesMessageComposer", "CloseIssuesMessageComposer", "CloseIssueDefaultActionMessageComposer",
    "DefaultSanctionMessageComposer", "ModToolPreferencesComposer", "SomethingNewMessageComposer",
  ];
  for (const name of [...allowed, ...blocked]) connection.send(composer(name));
  assert.deepEqual(sent, allowed);
  assert.equal(connection.id, 7);
  assert.equal(mod.toasts.length, blocked.length - 1);
  assert.match(mod.toasts[0], /^ModBan stays in the client/);
});

test("mod tools answer moderator requests in the client and block them", async () => {
  const users = [{ id: 1, name: "a", kind: "user" }];
  const mod = load("mod-tools/mod-tools.js", { game: { room: { id: 3, users, user: (id) => users.find((user) => user.id === id) } } });
  for (const name of ["GetModeratorRoomInfo", "GetRoomChatlog", "GetRoomVisits", "RoomUsersClassification", "PeerUsersClassification"]) {
    assert.equal(mod.fire("out", name, { args: [0, 3] }).blocked, true, name);
  }
  assert.equal(mod.fire("out", "GetModeratorUserInfo", { args: [1] }).blocked, true);
  assert.equal(mod.fire("out", "Chat", { args: ["hi"] }).blocked, false);
  await settle(20);
  assert.deepEqual(mod.injected.map((packet) => packet.name).sort(), ["ModeratorRoomInfo", "ModeratorUserInfo", "RoomChatlog", "RoomVisits", "UserClassification"]);
  assert.deepEqual(plain(mod.sent), [["GetExtendedProfile", 1, false]]);
});

test("catalog watch packs offer ids and reads them back", () => {
  const { get } = load("catalog-watch/catalog-watch.js");
  const ids = [3, 40, 41, 1000, 123456];
  assert.equal(get("packOffers")(ids), "3,11,1,qn,2mhk");
  assert.deepEqual(plain(get("unpackOffers")(get("packOffers")(ids))), ids);
  assert.deepEqual(plain(get("unpackOffers")("")), []);
});

test("catalog watch flattens the index and finds what changed", () => {
  const { get } = load("catalog-watch/catalog-watch.js");
  const root = {
    pageId: -1,
    children: [
      { pageId: 1, localization: "Shop", visible: true, offerIds: [], children: [{ pageId: 2, pageName: "chairs", visible: true, offerIds: [5, 1] }] },
      { pageId: 3, localization: "Old", visible: true, offerIds: [9] },
    ],
  };
  const before = get("flatten")(root);
  assert.deepEqual(plain([...before.get(2).offers]), [1, 5]);
  assert.equal(get("pathOf")(before, 2), "Shop");
  const after = get("unpack")(get("pack")(before));
  after.get(2).offers = [1, 6];
  after.get(1).caption = "Store";
  after.delete(3);
  after.set(4, { caption: "New", visible: false, parent: 1, offers: [] });
  const changes = plain(get("diff")(before, after)).map(({ kind, page, detail }) => [kind, page, detail]);
  assert.deepEqual(changes, [
    ["Renamed", "Store", "was Shop"],
    ["New offers", "chairs", "1 new"],
    ["Removed offers", "chairs", "1 gone"],
    ["New page", "New", "Store"],
    ["Removed page", "Old", ""],
  ]);
});

test("catalog watch keeps the old catalog until the changes are read", async () => {
  const page = (offerIds) => ({ pageId: -1, children: [{ pageId: 1, localization: "A", visible: true, offerIds }, { pageId: 2, localization: "B", visible: true, offerIds: [] }, { pageId: 3, localization: "C", visible: true, offerIds: [] }] });
  const watch = load("catalog-watch/catalog-watch.js");
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: page([1]) } });
  await settle();
  const first = watch.store.get("catalog:hotel");
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: page([1, 2]) } });
  assert.equal(watch.store.get("catalog:hotel"), first);
  await settle(50);
  const [report] = watch.store.get("history");
  assert.deepEqual(plain(report.changes.map((change) => [change.kind, change.detail])), [["New offers", "1 new, not read"]]);
  assert.notEqual(watch.store.get("catalog:hotel"), first);
});

const catalog = (offerIds, ids = [1, 2, 3]) => ({ pageId: -1, children: ids.map((pageId, at) => ({ pageId, localization: `P${pageId}`, visible: true, offerIds: at ? [] : offerIds })) });
const writes = (watch) => {
  const log = [];
  const set = watch.store.set.bind(watch.store);
  watch.store.set = (key, value) => (log.push([key, key === "history" ? value.length : unpackOffersOf(watch, value)]), set(key, value));
  return log;
};
const unpackOffersOf = (watch, saved) => plain(watch.get("unpack")(saved.pages).get(1)?.offers ?? []);

test("catalog watch handles one update at a time", async () => {
  const watch = load("catalog-watch/catalog-watch.js");
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([1]) } });
  await settle();
  const log = writes(watch);
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([1, 2]) } });
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([1, 2, 3]) } });
  await settle(80);
  assert.deepEqual(log, [["catalog:hotel", [1, 2]], ["history", 1], ["catalog:hotel", [1, 2, 3]], ["history", 2]]);
  assert.deepEqual(plain(watch.store.get("history").map((report) => report.changes.map((change) => change.detail))), [["1 new, not read"], ["1 new, not read"]]);
});

test("catalog watch saves a replaced catalog without reading pages or reporting", async () => {
  const watch = load("catalog-watch/catalog-watch.js", { storage: { history: [{ time: "2026-12-01T00:00:00.000Z", hotel: "hotel", changes: [] }] } });
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([1]) } });
  await settle();
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([4], [10, 11, 12]) } });
  await settle(30);
  assert.deepEqual(watch.sent, []);
  assert.equal(watch.get("state").busy, "New catalog saved, 6 changes");
  assert.equal(watch.store.get("history").length, 1);
  assert.deepEqual(plain([...watch.get("unpack")(watch.store.get("catalog:hotel").pages).keys()]), [10, 11, 12]);
  assert.equal(watch.toasts.length, 0);
});

test("catalog watch saves under the hotel it started with", async () => {
  const watch = load("catalog-watch/catalog-watch.js");
  watch.oc.session = { server: "one" };
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([1]) } });
  await settle();
  watch.fire("in", "CatalogIndex", { values: { catalogType: "NORMAL", root: catalog([1, 2]) } });
  watch.oc.session = { server: "two" };
  await settle(50);
  assert.deepEqual(unpackOffersOf(watch, watch.store.get("catalog:one")), [1, 2]);
  assert.equal(watch.store.has("catalog:two"), false);
  assert.equal(watch.store.get("history")[0].hotel, "one");
});

test("packet triggers fill in values that fit the field", () => {
  const { get } = load("packet-triggers/packet-triggers.js");
  const fillIn = get("fillIn");
  const message = { values: { text: 'say "hi"', user: { id: 12 } }, parts: [["i", 4]] };
  assert.equal(fillIn("{out:Chat}{s:$text}{i:$user.id}{i:$1}", message), '{out:Chat}{s:"say \\"hi\\""}{i:12}{i:4}');
  assert.equal(fillIn('{s:"<$text>"}', message), '{s:"<say \\"hi\\">"}');
  assert.equal(fillIn("{i:$missing}", message), "{i:$missing}");
  assert.throws(() => fillIn("{i:$text}", message), /does not fit/);
  assert.deepEqual(plain(get("parseWhen")("in: Chat ")), { side: "in", name: "Chat" });
  assert.equal(get("parseWhen")("up:Chat"), null);
  assert.equal(get("comboOf")({ ctrlKey: true, shiftKey: true, key: "!", code: "Digit1" }), "Ctrl+Shift+1");
});

test("market average describes the marketplace stats", () => {
  const line = load("market-average/market-average.js").get("line");
  assert.equal(line(null), "");
  assert.equal(line({ offerCount: 0, averagePrice: 0 }), "Marketplace: not sold lately");
  assert.equal(line({ offerCount: 2, averagePrice: 0, lowestCurrentPrice: 5 }), "Marketplace: 2 for sale, lowest 5");
  assert.equal(line({ offerCount: 1, averagePrice: 7 }), "Marketplace: 7 on average\n1 for sale");
});

test("plant care counts only the plants it treated", async () => {
  const users = [{ id: 1, name: "a", kind: "pet", figure: "16 0 ffffff" }, { id: 2, name: "b", kind: "pet", figure: "16 1 ffffff" }, { id: 3, name: "dog", kind: "pet", figure: "0 1 ffffff" }];
  const room = { id: 9, users };
  const care = load("plant-care/plant-care.js", { game: { room } });
  const state = care.get("state");
  const running = care.get("treatAll")();
  assert.equal(state.treating, true);
  users.splice(1, 1);
  await running;
  assert.deepEqual(plain(care.sent), [["RespectPet", 1]]);
  assert.equal(state.busy, "Treated 1 plant.");
  assert.equal(state.treating, false);
});

test("plant care ignores a second click while treating", async () => {
  const users = [{ id: 1, name: "a", kind: "pet", figure: "16 0 ffffff" }, { id: 2, name: "b", kind: "pet", figure: "16 1 ffffff" }];
  const care = load("plant-care/plant-care.js", { game: { room: { id: 9, users } } });
  await Promise.all([care.get("treatAll")(), care.get("treatAll")()]);
  assert.deepEqual(plain(care.sent), [["RespectPet", 1], ["RespectPet", 2]]);
});

test("plant care clears the status when treating fails", async () => {
  const users = [{ id: 1, name: "a", kind: "pet", figure: "16 0 ffffff" }];
  const care = load("plant-care/plant-care.js", { game: { room: { id: 9, users } } });
  care.ext.packets.send = () => {
    throw new Error("offline");
  };
  await assert.rejects(care.get("treatAll")(), /offline/);
  const state = care.get("state");
  assert.equal(state.busy, "");
  assert.equal(state.treating, false);
});
