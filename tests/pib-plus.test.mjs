import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const FILES = ["photo", "core", "here", "wall", "arrange", "letters", "make"].map((name) => `pib-plus/${name}.js`);
const HEIGHTS = { "3,0": 3.6, "0,5": 3.6, "4,4": 2 };
const plain = (value) => JSON.parse(JSON.stringify(value));

function start({ wall = [], floor = true, scale = 32, ...game } = {}) {
  const objects = new Map();
  const gone = [];
  const engine = {
    _activeRoomActiveCanvas: 1,
    getLegacyGeometry: () => ({ scale, getTileHeight: (x, y) => HEIGHTS[`${x},${y}`] ?? 0 }),
    getFurniStackingHeightMap: () => ({ validateLocation: (x, y) => floor && x >= 1 && y >= 1 && x < 40 && y < 40 }),
    getRoomObject: (room, id) => objects.get(id) ?? null,
    disposeObjectWallItem: (room, id) => gone.push(id),
    getRoomCanvasGeometry: () => null,
    getRoomCanvas: () => null,
  };
  const room = { id: 1, isOwner: true, get wallItems() { return wall.map((item) => ({ typeId: 7, className: "poster", name: "Poster", ownerId: 5, ...item })); } };
  const loaded = load(FILES, { game: { engine, room, me: { id: 5 }, ...game } });
  loaded.oc.class = (name) => (name === "Vector3d" ? class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } } : undefined);
  loaded.ext.ui.confirm = async () => true;
  loaded.ext.packets.intercept = () => () => {};
  const { parts } = loaded.ext;
  for (const { id, at } of wall) {
    const place = parts.readPlace(at);
    const object = { spot: parts.pointOf(place), turned: { x: place.side === "r" ? 180 : 90 }, getModel: () => ({ getString: () => "1" }), getVisualization: () => null };
    Object.assign(object, { getLocation: () => object.spot, getDirection: () => object.turned, setLocation: (spot) => (object.spot = spot), setDirection: (turned) => (object.turned = turned) });
    objects.set(id, object);
  }
  // The hotel answers every move with where the item is now.
  loaded.ext.packets.waitFor = (side, name, { where }) =>
    new Promise((done, failed) => setTimeout(() => {
      const [last, id] = loaded.sent.at(-1);
      const message = { values: { data: { id }, itemId: String(id) } };
      if (!loaded.deaf && where(message)) done(message);
      else failed(new Error(`${last} was not answered`));
    }, 1));
  return Object.assign(loaded, { parts, room, objects, gone });
}

test("a place is where the client puts it, to the last step", () => {
  const { parts } = start();
  const point = (at) => Object.values(parts.pointOf(parts.readPlace(at))).map((value) => Number(value.toFixed(6)));
  // As the client itself has them.
  assert.deepEqual(point(":w=3,0 l=10,40 r"), [3.125, 0.5, 1.4125]);
  assert.deepEqual(point(":w=0,5 l=10,40 l"), [0.5, 4.875, 1.2875]);
});

test("a room can have more steps in a tile", () => {
  const { parts } = start({ scale: 64 });
  const place = parts.readPlace(":w=5,0 l=10,30 r");
  const { x, y, z } = parts.pointOf(place);
  assert.deepEqual([x, y, z].map((value) => Number(value.toFixed(6))), [4.8125, 0.5, -0.78125]);
  assert.equal(parts.writePlace(parts.placeOf({ x, y, z }, 180)), ":w=5,0 l=10,30 r");
  assert.equal(parts.writePlace(parts.move(place, 32)), ":w=6,0 l=10,14 r");
});

test("a place comes back exactly, from text and from the room", () => {
  const { parts } = start();
  for (const side of ["l", "r"])
    for (let x = -4; x < 6; x++)
      for (let y = -4; y < 6; y++)
        for (let left = 0; left < 16; left++)
          for (const down of [-173, -1, 0, 7, 40, 211]) {
            const at = `:w=${x},${y} l=${left + (side === "l" ? 1 : 0)},${down} ${side}`;
            const place = parts.readPlace(at);
            assert.equal(parts.writePlace(place), at);
            assert.equal(parts.writePlace(parts.placeOf(parts.pointOf(place), side === "r" ? 180 : 90)), at);
          }
  for (const wrong of ["", null, ":w=1,2 l=3 r", ":w=1.5,2 l=3,4 r", "leftwall 1,2,3"]) assert.equal(parts.readPlace(wrong), null);
});

test("moving and coming nearer keep the spot on the screen", () => {
  const { parts } = start();
  for (const at of [":w=3,0 l=10,40 r", ":w=0,5 l=10,40 l", ":w=9,9 l=1,-30 l"]) {
    const place = parts.readPlace(at);
    const [x, y] = parts.spotOf(place);
    for (const [across, down] of [[1, 0], [0, 1], [-37, 12], [200, -90]]) {
      const [a, b] = parts.spotOf(parts.move(place, across, down));
      assert.equal(a, x + across);
      // Heights of walls are not whole, so another tile can round it by half a step.
      assert.ok(Math.abs(b - y - down) <= 0.5 + 1e-9);
    }
    const near = parts.nearer(place, 3);
    assert.deepEqual([near.x, near.y], [place.x + 3, place.y + 3]);
    assert.equal(parts.spotOf(near)[0], x);
    assert.ok(Math.abs(parts.spotOf(near)[1] - y) <= 0.5 + 1e-9);
  }
});

test("around a corner an item stays in front of the wall", () => {
  const { parts } = start();
  const place = parts.move(parts.readPlace(":w=0,2 l=8,40 l"), 80);
  assert.ok(place.y < 0);
  const seen = parts.inSight(place);
  assert.ok(seen.y >= 1);
  assert.equal(parts.spotOf(seen)[0], parts.spotOf(place)[0]);
  assert.equal(parts.inSight(parts.readPlace(":w=0,2 l=8,40 l")).y, 2);
});

test("items are lined up by their pictures, and the first stays", () => {
  const { parts } = start();
  const box = (left, top, width, height) => ({ left, top, width, height });
  const items = [[":w=9,9 l=0,0 r", box(-5, -5, 10, 10)], [":w=12,9 l=3,8 r", box(0, 0, 20, 10)], [":w=15,9 l=0,20 r", box(-2, -3, 6, 30)]].map(([at, box]) => ({ place: parts.readPlace(at), box }));
  const edges = (places) => places.map((place, at) => {
    const [x, y] = parts.spotOf(place);
    return [x + items[at].box.left, y + items[at].box.top];
  });
  const [[left, top]] = edges(items.map(({ place }) => place));
  assert.deepEqual(plain(edges(parts.arrange(items, { shape: "row", across: 2 }))), [[left, top], [left + 12, top], [left + 34, top]]);
  assert.deepEqual(plain(edges(parts.arrange(items, { shape: "row", across: 2, slant: true }))), [[left, top], [left + 12, top + 6], [left + 34, top + 17]]);
  assert.deepEqual(plain(edges(parts.arrange(items, { shape: "column", down: 1 }))), [[left, top], [left, top + 11], [left, top + 22]]);
  assert.deepEqual(plain(edges(parts.arrange(items, { shape: "grid", columns: 2, across: 1, down: 1 }))), [[left, top], [left + 11, top], [left, top + 11]]);
  const gaps = edges(parts.arrange(items, { shape: "across" }));
  assert.ok(Math.abs(gaps[1][0] - gaps[0][0] - 10 - (gaps[2][0] - gaps[1][0] - 20)) <= 1);
});

test("letters are drawn as written, on as many lines as asked", () => {
  const { parts } = start();
  assert.deepEqual(plain(parts.textCells("i")), [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]);
  assert.deepEqual(plain(parts.textCells("\u00e9")), plain(parts.textCells("E")));
  assert.equal(parts.textCells("i i")[5][0], 4);
  assert.equal(parts.textCells("i|i")[5][1], 6);
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") assert.ok(parts.textCells(letter).length >= 5, letter);
});

test("a picture is black and white, and what is see-through is white", () => {
  const { parts } = start();
  const pixels = [0, 0, 0, 255, 255, 255, 255, 255, 100, 100, 100, 255, 0, 0, 0, 0];
  assert.deepEqual(plain(parts.pictureCells(pixels, 2, 50)), [[0, 0], [0, 1]]);
  assert.deepEqual(plain(parts.pictureCells(pixels, 2, 20)), [[0, 0]]);
  assert.deepEqual(plain(parts.fitPicture(620, 100)), [62, 10]);
});

const WALL = [{ id: 1, at: ":w=9,9 l=0,0 r" }, { id: 2, at: ":w=12,9 l=0,0 r" }];
test("moves are sent after a yes, and can be undone", async () => {
  const { parts, sent, ext } = start({ wall: WALL });
  const asked = [];
  ext.ui.confirm = async (text) => (asked.push(text), true);
  for (const { id, shown } of parts.items()) parts.plan(id, parts.move(shown, 1, 2));
  assert.equal(sent.length, 0);
  await parts.sendDraft();
  assert.deepEqual(asked, ["Move 2 wall items in Room 1?"]);
  assert.deepEqual(sent.map((each) => each.slice(0, 4)), [["MoveWallItem", 1, 20, ":w=9,9 l=1,2 r"], ["MoveWallItem", 2, 20, ":w=12,9 l=1,2 r"]]);
  await parts.undoLast();
  assert.deepEqual(sent.slice(2).map(([, , , at]) => at), [":w=9,9 l=0,0 r", ":w=12,9 l=0,0 r"]);
  assert.equal(parts.lastStep(), undefined);
});

test("without a yes nothing is sent, and it can be put back", async () => {
  const { parts, sent, ext } = start({ wall: WALL });
  ext.ui.confirm = async () => false;
  parts.plan(1, parts.readPlace(":w=20,9 l=0,0 r"));
  await parts.sendDraft();
  assert.equal(sent.length, 0);
  assert.equal(parts.draft.size, 1);
  parts.putBack();
  assert.equal(parts.writePlace(parts.items()[0].shown), WALL[0].at);
});

test("nothing is moved in another room", async () => {
  const { parts, sent, ext, fire } = start({ wall: WALL });
  ext.ui.confirm = async () => (fire("out", "OpenFlatConnection"), true);
  parts.plan(1, parts.readPlace(":w=20,9 l=0,0 r"));
  await parts.sendDraft();
  assert.equal(sent.length, 0);
  assert.equal(parts.work.note, "Stopped");
});

test("wall items of somebody else are left alone without rights", async () => {
  const { parts, sent, room } = start({ wall: [{ ...WALL[0], ownerId: 9 }, WALL[1]] });
  Object.assign(room, { isOwner: false, controllerLevel: 0 });
  for (const { id, shown } of parts.items()) parts.plan(id, parts.move(shown, 3));
  await parts.sendDraft();
  assert.deepEqual(sent.map(([, id]) => id), [2]);
});

test("it gives up when the hotel refuses", async () => {
  const wall = Array.from({ length: 8 }, (_, at) => ({ id: at + 1, at: `:w=${at + 5},9 l=0,0 r` }));
  const loaded = start({ wall });
  loaded.deaf = true;
  for (const { id, shown } of loaded.parts.items()) loaded.parts.plan(id, loaded.parts.move(shown, 3));
  await loaded.parts.sendDraft();
  assert.equal(new Set(loaded.sent.map(([, id]) => id)).size, 3);
  assert.equal(loaded.parts.work.failed, true);
  await settle();
  assert.deepEqual(plain(loaded.parts.items().map(({ shown }) => loaded.parts.writePlace(shown))), wall.map(({ at }) => at));
});

test("only what it placed itself is taken away, and notes are thrown away", async () => {
  const { parts, sent } = start({ wall: [WALL[0], WALL[1], { id: 3, at: ":w=20,9 l=0,0 r", typeId: 8 }] });
  parts.made.jobs = [{ room: 1, type: 7, note: false, ids: [1, 3] }, { room: 1, type: 7, note: true, ids: [2] }, { room: 2, type: 8, note: false, ids: [3] }];
  assert.deepEqual(plain(parts.standing().map(({ id }) => id)), [1, 2]);
  await parts.pickUpMade();
  assert.deepEqual(plain(sent.filter(([name]) => /Pickup|Remove/.test(name))), [["PickupObject", 1, 20, true], ["RemoveItem", 2]]);
});
