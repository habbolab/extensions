import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

test("nothing more is bought once the catalog has new prices", async () => {
  const { ext, fire } = load([]);
  const items = [{ id: 1, name: "chair", wall: false, x: 1, y: 1, dir: 0 }, { id: 2, name: "chair", wall: false, x: 2, y: 1, dir: 0 }];
  const draft = Object.assign([...items], { toArray: () => [...items] });
  const bought = [];
  const nothing = () => {};
  ext.ui.confirm = async () => true;
  const tap = ext.packets.intercept;
  ext.packets.intercept = (...args) => (tap(...args), () => {});
  ext.packets.waitFor = async (side, name) => (Array.isArray(name) ? { name: "PurchaseOK" } : { values: { getFurni: () => [{ itemType: "S", itemTypeId: 1, itemId: 100 + bought.length }] } });
  ext.parts = {
    draft, planState: { room: 1 }, inventory: { floor: new Map(), wall: new Map() }, stock: {}, work: {},
    show: nothing, release: nothing, unseen: nothing, built: nothing, gate: async () => {}, stay: nothing, sleep: async () => {}, tick: nothing, problem: nothing, ask: async () => {},
    roomId: () => 1, roomName: () => "Hall", rights: () => true, visitNow: () => 1, nameOf: () => "chair", titleOf: () => "Chair",
    readStock: async () => ({}), askPrices: async () => {}, offerOf: () => ({}), costText: () => "6 credits",
    tally: () => [{ key: "f chair", packs: 2, offer: { pageId: 1, offerId: 2 } }], totals: () => ({ have: 0, buy: 2, unsold: 0, unknown: 0 }),
    send: async (kind, name) => {
      bought.push(name);
      fire("in", "CatalogPublished");
    },
    Placer: class {
      floor = async () => ({ id: 9 });
      close() {}
    },
    run: async (title, steps, task) => task(async () => {}),
  };
  const { readFileSync } = await import("node:fs");
  new Function("oc", readFileSync(new URL("../extensions/room-planner/build.js", import.meta.url), "utf8"))({ extension: () => ext });
  await ext.parts.buildPlan();
  assert.deepEqual(bought, ["PurchaseFromCatalog"]);
});
