import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const FILES = ["core", "room", "wired", "posters", "place", "ask-tile", "shape", "move", "stack", "pickup", "floor"].map((name) => `build-tools/${name}.js`);
const KINDS = { chair: [1, 1], sofa: [2, 1] };
const start = (map = "00000\r00000\r00000\r00000\r00000") => {
  const directions = {};
  const sessionDataManager = { getFloorItemDataByName: (name) => KINDS[name] && { tileSizeX: KINDS[name][0], tileSizeY: KINDS[name][1], localizedName: name } };
  const engine = { sessionDataManager, getRoomObject: (_, id) => ({ getModel: () => ({ getNumberArray: () => directions[id] ?? null }) }) };
  const loaded = load(FILES, { game: { room: { id: 1, isOwner: true }, me: { id: 5, x: 4, y: 4 }, engine } });
  const { parts } = loaded.ext;
  Object.assign(parts.room, { id: 1, complete: true, map, door: { x: 0, y: 0 } });
  const put = (id, name, x, y, z = 0, dir = 0, more = {}) => parts.room.floor.set(id, { id, name, x, y, z, dir, state: "0", owner: 5, ...more });
  return { ...loaded, parts, put, directions, items: () => [...parts.room.floor.values()] };
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const spots = (targets) => plain(targets).map(({ x, y, z, dir }) => [x, y, z, dir]);
const AREA = { x: 0, y: 0, w: 3, h: 2 };

test("an area that is turned keeps everything in its place to each other", () => {
  const { parts, put, items } = start();
  put(1, "chair", 0, 0, 0.5, 2);
  put(2, "sofa", 1, 1, 0, 0);
  assert.deepEqual(spots(parts.plan(items(), AREA, [1, 1], { turn: 1 })), [[2, 1, 0.5, 4], [1, 2, 0, 2]]);
  assert.deepEqual(spots(parts.plan(items(), AREA, [1, 1], { turn: 2 })), [[3, 2, 0.5, 6], [1, 1, 0, 4]]);
});

test("four turns and two mirrors are nothing", () => {
  const { parts } = start();
  const spot = { x: 1, y: 0, w: 2, h: 1, dir: 6 };
  const area = { w: 5, h: 3 };
  let now = spot;
  for (const [w, h] of [[5, 3], [3, 5], [5, 3], [3, 5]]) now = parts.placed(now, { w, h }, { turn: 1 });
  assert.deepEqual(plain(now), spot);
  for (const mirror of ["x", "y"]) assert.deepEqual(plain(parts.placed(parts.placed(spot, area, { mirror }), area, { mirror })), spot);
});

test("a furni without that direction shows its other side, or says that it does not turn", () => {
  const { parts, put, items, directions } = start();
  put(1, "sofa", 0, 0, 0, 2);
  put(2, "sofa", 0, 0, 0, 0);
  directions[1] = [0, 90];
  directions[2] = [0];
  const [two, one] = parts.plan(items(), AREA, [0, 0], { turn: 1 });
  assert.deepEqual([two.dir, Boolean(two.stuck)], [0, false]);
  assert.deepEqual([one.dir, one.stuck], [0, true]);
});

test("heights are kept from the floor, made the same, or added to", () => {
  const { parts, put, items } = start("00000\r00000\r22222\r22222\r22222");
  put(1, "chair", 0, 0, 1.25);
  const z = (options) => parts.plan(items(), AREA, [0, 2], options)[0].z;
  assert.equal(z({}), 3.25);
  assert.equal(z({ heights: "one", value: 4 }), 4);
  assert.equal(z({ heights: "add", value: -0.5 }), 2.75);
  assert.throws(() => parts.checkPlan(parts.plan(items(), AREA, [0, 2], { heights: "add", value: -9 })), /under the floor/);
  assert.throws(() => parts.checkPlan(parts.plan(items(), AREA, [9, 9], {})), /does not fit/);
});

test("stacking tiles are only for where furni meets other furni", () => {
  const { parts, put } = start();
  put(1, "chair", 0, 0);
  put(2, "chair", 1, 0);
  put(3, "chair", 4, 0);
  const to = (id, x, y) => ({ id, name: "chair", x, y, z: 0, dir: 0 });
  assert.deepEqual([...parts.crowded([to(1, 3, 3)])], []);
  assert.deepEqual([...parts.crowded([to(1, 1, 0), to(2, 2, 0)])], ["1 0"]);
  assert.deepEqual([...parts.crowded([to(1, 4, 0)])], ["4 0"]);
});

test("a stacking tile of yours is not taken for one that was left behind", () => {
  const { parts, put, store } = start();
  put(9, "tile_stackmagic", 2, 2);
  store.set("tiles", { 1: [{ id: 9, name: "tile_stackmagic", x: 1, y: 1 }] });
  assert.equal(parts.ours.here().length, 0);
  store.set("tiles", { 1: [{ id: 9, name: "tile_stackmagic", x: 2, y: 2 }], 2: [{ id: 9, name: "tile_stackmagic", x: 2, y: 2 }] });
  assert.equal(parts.ours.here().length, 1);
});

test("nothing is moved or picked up without a yes, and the question says how many and whose", async () => {
  const { parts, put, sent, ext } = start();
  put(1, "chair", 1, 1);
  put(2, "chair", 2, 1, 0, 0, { owner: 6 });
  const asked = [];
  ext.ui.confirm = async (text) => (asked.push(text), false);
  await assert.rejects(parts.clear({ key: "floor chair" }), /Stopped/);
  await assert.rejects(parts.moveArea(AREA, [2, 2], {}), /Stopped/);
  assert.match(asked[0], /^Pick up 2 times chair in .*\? One of them is not yours\.$/);
  assert.match(asked[1], /^Move 2 furni in /);
  assert.ok(!sent.some(([name]) => /PickupObject|MoveObject/.test(name)));
});

test("a question that is answered in another room does nothing", async () => {
  const { parts, put, sent, ext } = start();
  put(1, "chair", 1, 1);
  ext.ui.confirm = async () => ((parts.room.id = 2), true);
  await assert.rejects(parts.clear({ key: "floor chair" }), /another room/);
  assert.ok(!sent.some(([name]) => name === "PickupObject"));
});

test("furni is counted by name and by owner", () => {
  const { parts, put } = start();
  put(1, "chair", 1, 1);
  put(2, "chair", 2, 1, 0, 0, { owner: 6 });
  put(3, "sofa", 3, 1);
  const counts = (owners) => plain(parts.groups(owners)).map(({ name, count, mine }) => [name, count, mine]);
  assert.deepEqual(counts("all"), [["chair", 2, 1], ["sofa", 1, 1]]);
  assert.deepEqual(counts("others"), [["chair", 1, 0]]);
});

test("the floor keeps the door, what has furni on it, and as much around it as asked", () => {
  const { parts, put } = start("0000\r0120\r0000\r0000");
  put(1, "sofa", 1, 1);
  assert.deepEqual([parts.cutDown().map, parts.cutDown().gone], ["0xxx\rx12x\rxxxx\rxxxx", 13]);
  assert.equal(parts.cutDown(1).map, "0000\r0120\r0000\rxxxx");
});

test("an area is filled with furni next to each other", () => {
  const { spotsIn } = start().parts;
  assert.deepEqual(plain(spotsIn({ x: 1, y: 1, w: 5, h: 2 }, [2, 1])), [[1, 1], [3, 1], [1, 2], [3, 2]]);
  assert.deepEqual(plain(spotsIn({ x: 1, y: 1, w: 1, h: 1 }, [2, 1])), []);
});

test("a stacking tile that is found after you left is not noted as yours", async () => {
  const { parts, ext, oc, store, sent } = start();
  const tap = ext.packets.intercept;
  ext.packets.intercept = (...args) => (tap(...args), () => {});
  const info = { id: 50, tileSizeX: 1, tileSizeY: 1, bcOfferId: 3 };
  ext.game.engine.sessionDataManager.getFloorItemDataByName = () => info;
  oc.send = (...args) => {
    sent.push(args);
    if (args[0] !== "BuildersClubPlaceRoomItem") return true;
    parts.room.id = 2;
    parts.room.floor.clear();
    parts.room.floor.set(70, { id: 70, type: 50, name: "tile_stackmagic", x: 1, y: 1, z: 0, dir: 0 });
    return true;
  };
  await parts.onCarpet(async () => {}, new Set(["1 1"]), 0, async () => {});
  assert.deepEqual(plain(store.get("tiles") ?? {}), {});
});
