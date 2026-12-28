import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const FILES = ["core", "room", "wired", "store", "variables", "copy", "posters", "place", "build", "sections", "check", "projects", "picture"].map((name) => `room-tools/${name}.js`);
const start = (game = {}) => {
  const loaded = load(FILES, { game: { room: { id: 1, isOwner: true }, ...game } });
  return { ...loaded, parts: loaded.ext.parts };
};
const chair = (id, x = 1) => ({ id, name: "chair", x, y: 1, z: 0, dir: 0, state: "0" });
const box = (id, name, kind, more = {}) => ({ id, name, kind, ints: [], text: "", items: [], items2: [], vars: [], furniFrom: [], usersFrom: [], most: 20, ...more });
const plain = (value) => JSON.parse(JSON.stringify(value));

test("furni is only picked up in the room it was asked in", async () => {
  const { parts, sent } = start();
  const { room } = parts;
  const fill = (id) => {
    Object.assign(room, { id, complete: true });
    room.floor.clear();
    for (let at = 0; at < 50; at++) room.floor.set(at, chair(at));
  };
  fill(1);
  const job = parts.run("Picking up", ["Furni"], async () => {
    parts.stay();
    await parts.pickUp([...room.floor.keys()]);
  });
  while (sent.length < 3) await settle(1);
  room.leaving = true;
  const before = sent.length;
  await settle(20);
  fill(2);
  room.leaving = false;
  await job;
  assert.equal(sent.length, before);
  assert.equal(parts.work.failed, true);
  assert.equal(room.floor.size, 50);
});

test("a room that is being entered again is not taken for an empty one", async () => {
  const { parts, sent } = start();
  const { room } = parts;
  Object.assign(room, { id: 1, complete: true });
  for (let at = 0; at < 20; at++) room.floor.set(at, chair(at));
  let left = null;
  const job = parts.run("Picking up", ["Furni"], async () => {
    parts.stay();
    left = await parts.pickUp([...room.floor.keys()]);
  });
  while (sent.length < 3) await settle(1);
  room.floor.clear();
  room.complete = false;
  await job;
  assert.equal(parts.work.failed, true);
  assert.equal(left, null);
});

test("a number that is another furni by now is left alone", async () => {
  const { parts, sent } = start();
  const { room } = parts;
  room.floor.set(1, chair(1)).set(2, chair(2));
  const picking = parts.pickUp([1, 2]);
  room.floor.set(2, { ...chair(2), name: "throne" });
  room.floor.delete(1);
  await picking;
  assert.ok(!sent.some(([, id]) => id === 2));
});

test("nothing is picked up without a yes", async () => {
  const { parts, sent, ext } = start({ me: { x: 0, y: 0 } });
  Object.assign(parts.room, { id: 1, complete: true, map: "000\r000", door: { x: 0, y: 0 } });
  parts.room.floor.set(1, chair(1));
  let asked = "";
  ext.ui.confirm = async (text) => ((asked = text), false);
  await assert.rejects(parts.clearSection({ x: 0, y: 0, w: 5, h: 5 }), /Stopped/);
  assert.match(asked, /^Pick up 1 furni in /);
  assert.deepEqual(sent.filter(([name]) => name === "PickupObject"), []);
});

test("a copy of an older room tool is read with its snapshots", () => {
  const { parts } = start();
  const [record] = parts.readFile({
    hotel: "nl", room_id: 7, floor_map: "000\r", entry_x: 0, entry_y: 0,
    floor_layout: [{ id: 5, classname: "wf_act_match_to_sshot", x: 1, y: 0, z: 0, rotation: 2, state: null }],
    wall_layout: [{ id: "9", classname: "poster", location: ":w=1,2 l=3,4 r a=-5", state: 12 }],
    wired: { effects: [{ wiredId: 5, classname: "wf_act_match_to_sshot", options: [1], items: [6], variableIds: [3] }], bindings: [{ wiredId: 5, furniId: 6, state: "1", rotation: 0, location: { x: 2, y: 3 }, altitude: 100 }] },
  }, "Hall");
  assert.equal(record.map, "000");
  assert.deepEqual(plain(record.floor[0]), { id: 5, name: "wf_act_match_to_sshot", x: 1, y: 0, z: 0, dir: 2, state: "" });
  assert.equal(record.wall[0].at, ":w=1,2 l=3,4 r");
  assert.equal(record.wired.boxes[0].text, "6,1,0,2,3,100");
  assert.deepEqual(plain(record.wired.boxes[0].vars), ["3"]);
  assert.throws(() => parts.readFile({}, "Other"), /Other is not a room/);
});

test("letters that were written twice are repaired, others stay", () => {
  const { repaired } = start().parts;
  assert.equal(repaired(Buffer.from("câble à coudre", "utf8").toString("latin1")), "câble à coudre");
  assert.equal(repaired("câble"), "câble");
  assert.equal(repaired("plain"), "plain");
});

test("variables get the number they have here, and stay as they are in their own room", () => {
  const { Names } = start().parts;
  const names = new Names({ ids: new Map([[10, 20]]), same: true });
  names.learn("100", "200");
  assert.equal(names.of("100", {}), "200");
  assert.equal(names.of("100\tname", {}), "200\tname");
  assert.equal(names.of("s100-10-2", {}), "s200-20-2");
  assert.equal(names.of("-110", {}), "-110");
  assert.equal(names.of("999", {}), "0");
  assert.deepEqual([...names.lost], ["999"]);
  assert.equal(new Names({ ids: new Map(), keep: true }).of("999", {}), "999");
});

test("the wired check finds what is wrong", () => {
  const { problemsOf } = start().parts;
  const spots = { 1: [1, 1], 2: [1, 1], 3: [2, 2], 4: [3, 3], 5: [3, 3], 6: [9, 9], 7: [4, 4], 8: [4, 4] };
  const floor = new Map(Object.entries(spots).map(([id, [x, y]]) => [Number(id), { id: Number(id), x, y }]));
  const boxes = [
    box(1, "wf_trg_click_furni", "trigger", { items: [77], furniFrom: [100] }),
    box(2, "wf_act_toggle_state", "effect", { items: [6], vars: ["5"] }),
    box(3, "wf_trg_recv_signal", "trigger", { items: [6] }),
    box(4, "wf_trg_enter_room", "trigger"),
    box(5, "wf_act_move_rotate", "effect", { furniFrom: [100] }),
    box(7, "wf_trg_click_furni", "trigger", { items: [-8], furniFrom: [100] }),
    box(8, "wf_act_give_var", "effect", { furniFrom: [100] }),
  ];
  const found = plain(problemsOf(boxes, floor, new Map([["1", {}]]), new Map([[8, {}]]))).map(({ id, why }) => `${id} ${why}`);
  assert.deepEqual(found, ["1 Picks 1 furni that is gone", "2 Its variable is gone", "3 Nothing sends to it", "5 No furni is picked", "3 No effect in its stack"]);
});

test("rooms of a project are linked by the numbers of their linkers", () => {
  const { linksBetween } = start().parts;
  const room = (id, target) => ({ floor: [{ id, name: "wf_room_linker" }], links: { [id]: target } });
  assert.equal(linksBetween([room(1, 2), room(2, 1), room(3, 99)]), 2);
});

test("a picture becomes blocks in the colours there are, on the floor or as a wall", () => {
  const { mosaic, sectionOf, widest } = start().parts.picture;
  const palette = [0xffffff, 0x222222, 0xe14218];
  const pixels = [[250, 20, 20, 255], [10, 10, 10, 255], [240, 240, 240, 255], [0, 0, 0, 0]].flat();
  const tiles = mosaic({ width: 2, height: 2, data: Uint8ClampedArray.from(pixels) }, palette);
  assert.deepEqual(plain(tiles), [[0xe14218, 0x222222], [0xffffff, null]]);
  const made = (way) => plain(sectionOf(tiles, { title: "Mine", block: "bc_block_1_recolorable", way }));
  const spots = ({ floor }) => floor.map(({ x, y, z }) => [x, y, z]);
  assert.deepEqual(spots(made("flat")), [[0, 0, 0], [1, 0, 0], [0, 1, 0]]);
  assert.deepEqual(spots(made("left")), [[0, 0, 1], [1, 0, 1], [0, 0, 0]]);
  assert.deepEqual(spots(made("right")), [[0, 1, 1], [0, 0, 1], [0, 1, 0]]);
  assert.deepEqual([made("flat").floor[0].map, made("flat").floor[0].state, made("left").floor[0].state], [{ r: 0xe1, g: 0x42, b: 0x18 }, "4", "0"]);
  assert.deepEqual([made("right").part, made("right").area], [true, { x: 0, y: 0, w: 1, h: 2 }]);
  assert.equal(widest({ naturalWidth: 100, naturalHeight: 400 }), 15);
});

const standingRoom = () => {
  const started = start({ me: { x: 0, y: 0 }, walk: () => {} });
  Object.assign(started.parts.room, { id: 1, complete: true, map: "00000\r00000\r00000", door: { x: 0, y: 0 } });
  return started;
};
const section = (more = {}) => ({ id: "r", part: true, title: "Part", room: 2, floor: [chair(1, 1)], wall: [], area: { x: 1, y: 1, w: 2, h: 1 }, ...more });

test("an update says how many it picks up, and leaves furni that only reaches into the part", async () => {
  const { parts, ext } = standingRoom();
  parts.room.floor.set(10, chair(10, 1)).set(11, chair(11, 2)).set(12, { ...chair(12, 0), name: "sofa" });
  ext.game.engine = { sessionDataManager: { getFloorItemDataByName: (name) => ({ tileSizeX: name === "sofa" ? 2 : 1, tileSizeY: 1 }) } };
  let asked = "";
  ext.ui.confirm = async (text) => ((asked = text), false);
  await assert.rejects(parts.updateSection(section(), {}, [1, 1]), /Stopped/);
  assert.match(asked, /^Update this part of .*\? 1 furni that is not in the copy is picked up\.$/);
});

test("a paste stays with its room while the inventory is coming", async () => {
  const { parts, sent, ext, oc } = standingRoom();
  const tap = ext.packets.intercept;
  ext.packets.intercept = (...args) => (tap(...args), () => {});
  oc.send = (...args) => {
    sent.push(args);
    if (args[0] === "RequestFurniInventory") parts.room.id = ext.game.room.id = 3;
    return true;
  };
  parts.store.put = async () => {};
  await parts.pasteSection(section(), {}, [1, 1]);
  assert.equal(parts.work.failed, true);
  assert.deepEqual(sent.map(([name]) => name).filter((name) => !/Inventory|OpenFlatConnection|GetGuestRoom/.test(name)), []);
});

test("going on with an update asks again before anything is placed or picked up", async () => {
  const { parts, sent, ext } = standingRoom();
  parts.room.floor.set(11, chair(11, 2));
  parts.store.get = async () => section();
  let asked = "";
  ext.ui.confirm = async (text) => ((asked = text), false);
  await assert.rejects(parts.goOn({ id: "p", record: "r", room: 1, tile: [1, 1], ids: [], options: { quiet: true, moves: true } }), /Stopped/);
  assert.match(asked, /^Update this part of /);
  assert.deepEqual(sent.filter(([name]) => name !== "GetGuestRoom"), []);
});
