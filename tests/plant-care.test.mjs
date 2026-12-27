import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const FILES = ["core", "here", "plants"].map((name) => `plant-care/${name}.js`);
const FIGURE = "16 0 FFFFFF";
const plain = (value) => JSON.parse(JSON.stringify(value));
const pet = (id, more = {}) => ({ id, ownerId: 1, ownerName: "Muts", petLevel: 7, canBreed: true, canRevive: false, hasBreedingPermission: false, figure: FIGURE, ...more });

// A hotel that answers what it takes. Its plants change as the real ones do.
function start(pets, { seeds = [], furni = [], refuse = () => false, ...room } = {}) {
  const shown = () => pets.map(({ id, figure }) => ({ id, index: id, kind: "pet", figure, name: `Plant ${id}`, x: id, y: 1 }));
  const floor = [...furni];
  const game = {
    me: { id: 1 },
    room: { id: 1, isOwner: true, get users() { return shown(); }, get furni() { return floor; }, ...room },
    session: { userDataManager: { getPetUserData: (id) => pets.find((each) => each.id === id) } },
    engine: {
      sessionDataManager: { getFloorItemData: (type) => ({ localizedName: "Seed", ...(type === 9 && { tileSizeX: 2, tileSizeY: 1 }) }) },
      getFurniStackingHeightMap: () => ({ width: 6, height: 6, validateLocation: (x, y) => x > 0 && y > 0 }),
    },
  };
  const loaded = load(FILES, { game });
  const { ext, sent } = loaded;
  const taps = new Set();
  ext.packets.intercept = (side, name, fn) => {
    const tap = { name, fn };
    taps.add(tap);
    return () => taps.delete(tap);
  };
  const answers = {
    GetPetInfo: (id) => ["PetInfo", { petId: id, level: 7, maxLevel: 7, remainingWellBeingSeconds: 7200, remainingGrowingSeconds: 0 }],
    CompostPlant: (id) => (pets.splice(pets.findIndex((each) => each.id === id), 1), ["UserRemove", { id: String(id) }]),
    TogglePetBreedingPermission: (id) => {
      const found = pets.find((each) => each.id === id);
      found.hasBreedingPermission = !found.hasBreedingPermission;
      return ["PetStatusUpdate", { petId: id }];
    },
    PlaceObject: (id, category, wall, x, y) => (floor.push({ id, typeId: 5, x, y, dir: 0 }), ["ObjectAdd", { data: { id, type: 5, x, y } }]),
    UseFurniture: (id) => (floor.splice(floor.findIndex((each) => each.id === id), 1), ["ObjectRemove", { id: String(id) }]),
  };
  ext.packets.waitFor = (side, name, { where }) =>
    new Promise((done, failed) => setTimeout(() => {
      const [last, ...args] = sent.at(-1);
      const answer = refuse(last, ...args) ? null : answers[last]?.(...args);
      const message = answer && { values: answer[1] };
      if (answer?.[0] === name && where(message)) done(message);
      else failed(new Error("no answer"));
    }, 1));
  const inventory = seeds.map((id) => ({ itemId: id, itemTypeId: 5, itemType: "S", category: 19 }));
  loaded.oc.send = (...args) => {
    sent.push(args);
    if (args[0] === "RequestFurniInventory") for (const { name, fn } of [...taps]) if (name === "FurniList") fn({ values: { fragmentNo: 0, totalFragments: 1, furniFragment: { getValues: () => inventory } } });
    return true;
  };
  const asked = [];
  ext.ui.confirm = async (text) => (asked.push(text), true);
  const of = (name) => sent.filter(([each]) => each === name).map(([, ...args]) => args);
  return { ...loaded, parts: ext.parts, asked, of, floor };
}

test("a plant is growing, fully grown or dead", () => {
  const { parts } = start([pet(1), pet(2, { petLevel: 3, canBreed: false }), pet(3, { canRevive: true }), pet(4, { figure: "3 0 FFFFFF" })]);
  assert.deepEqual(plain(parts.plants().map(parts.stateOf)), ["Fully grown", "Growing", "Dead"]);
  assert.equal(parts.plants()[2].breeds, false);
});

test("treating leaves dead plants alone", async () => {
  const { parts, of } = start([pet(1), pet(2, { canRevive: true }), pet(3, { ownerId: 9 })]);
  await parts.treat();
  assert.deepEqual(of("RespectPet"), [[1], [3]]);
});

test("only dead plants of your own are composted, after a yes", async () => {
  const { parts, of, asked, ext } = start([pet(1), pet(2, { canRevive: true }), pet(3, { canRevive: true, ownerId: 9 }), pet(4, { canRevive: true })]);
  ext.ui.confirm = async () => false;
  await parts.compost();
  assert.deepEqual(of("CompostPlant"), []);
  ext.ui.confirm = async (text) => (asked.push(text), true);
  await parts.compost();
  assert.match(asked[0], /^Compost 2 dead plants of yours in Room 1\?/);
  assert.deepEqual(of("CompostPlant"), [[2], [4]]);
});

test("nothing is composted in the room of somebody else", async () => {
  const { parts, of } = start([pet(1, { canRevive: true })], { isOwner: false });
  await parts.compost();
  assert.deepEqual(of("CompostPlant"), []);
});

test("a plant that was revived while it asked is not composted", async () => {
  const pets = [pet(1, { canRevive: true })];
  const { parts, of, ext } = start(pets);
  ext.ui.confirm = async () => ((pets[0].canRevive = false), true);
  await parts.compost();
  assert.deepEqual(of("CompostPlant"), []);
});

test("breeding is only switched where it has to be", async () => {
  const pets = [pet(1), pet(2, { hasBreedingPermission: true }), pet(3, { ownerId: 9 }), pet(4, { canBreed: false })];
  const { parts, of } = start(pets);
  await parts.setBreeding(true);
  assert.deepEqual(of("TogglePetBreedingPermission"), [[1]]);
  await parts.setBreeding(false);
  assert.deepEqual(of("TogglePetBreedingPermission"), [[1], [1], [2]]);
});

test("times are told in words", () => {
  const { parts } = start([]);
  assert.deepEqual([59, 3660, 86400, 200000].map(parts.lasts), ["0 min", "1 h 1 min", "24 h 0 min", "2 d 7 h"]);
  assert.equal(parts.left({ at: Date.now() - 60_000, water: 100 }, "water"), 40);
  assert.equal(parts.left({ at: Date.now() - 600_000, water: 100 }, "water"), 0);
});

test("the floor plan knows what is taken, turned furni too", () => {
  const { parts } = start([pet(4)], { furni: [{ typeId: 9, x: 2, y: 2, dir: 0 }, { typeId: 9, x: 5, y: 3, dir: 2 }] });
  const { tiles, taken, left, width } = parts.floorPlan();
  assert.deepEqual([tiles.size, left, width], [25, 1, 5]);
  assert.deepEqual([...taken].sort(), ["2 2", "3 2", "4 1", "5 3", "5 4"]);
});

test("a seed is put on a free tile and planted, and it gives up when refused", async () => {
  const { parts, of, floor } = start([], { seeds: [70, 71, 72], furni: [{ id: 1, typeId: 5, x: 3, y: 3, dir: 0 }] });
  await parts.readSeeds();
  await parts.plant(parts.bag.seeds[0], [[1, 1], [3, 3], [2, 1]]);
  assert.deepEqual(of("PlaceObject"), [[70, 10, "", 1, 1, 0], [71, 10, "", 2, 1, 0]]);
  assert.deepEqual(of("UseFurniture"), [[70, 0], [71, 0]]);
  assert.equal(floor.length, 1);
  assert.deepEqual(plain(parts.work.problems.map(({ why }) => why)), ["This tile is not free"]);

  const other = start([], { seeds: [1, 2, 3, 4, 5], refuse: (name) => name === "PlaceObject" });
  await other.parts.readSeeds();
  await other.parts.plant(other.parts.bag.seeds[0], [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]);
  assert.equal(other.of("PlaceObject").length, 3);
  assert.equal(other.parts.work.failed, true);
});

test("it stops when the room changes", async () => {
  const pets = Array.from({ length: 6 }, (_, at) => pet(at + 1));
  const { parts, sent, of, ext, fire } = start(pets);
  const { send } = ext.packets;
  ext.packets.send = (...args) => {
    send(...args);
    if (sent.length === 2) {
      pets.length = 0;
      fire("out", "OpenFlatConnection");
    }
  };
  await parts.treat();
  assert.equal(of("RespectPet").length, 2);
  assert.equal(parts.work.note, "Stopped");
});

test("a second click while treating does nothing, and a plant that left is skipped", async () => {
  const pets = [pet(1), pet(2), pet(3)];
  const { parts, of } = start(pets);
  const treating = parts.treat();
  assert.equal(parts.work.busy, true);
  pets.splice(1, 1);
  await Promise.all([treating, parts.treat()]);
  assert.deepEqual(of("RespectPet"), [[1], [3]]);
  assert.equal(parts.work.busy, false);
});

test("it is ready again after sending fails", async () => {
  const { parts, ext, failures } = start([pet(1)]);
  ext.packets.send = () => {
    throw new Error("offline");
  };
  await parts.treat();
  assert.equal(parts.work.busy, false);
  assert.equal(parts.work.note, "offline");
  assert.equal(failures.length, 1);
});
