import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

// A floor of two tiles by two: one is not there, the door is too high in the plan, and furni stands on one.
const plan = { getTileHeight: (x, y) => [[0, 3.6], [1, 4.6]][y][x] };
const stack = {
  width: 2,
  height: 2,
  getTileHeight: (x, y) => [[0, 0], [2.5, 0]][y][x],
  validateLocation: (x, y) => x >= 0 && x < 2 && y >= 0 && y < 2 && !(x === 1 && y === 1),
};
const engine = { activeRoomId: 1, getLegacyGeometry: () => plan, getFurniStackingHeightMap: () => stack };
const { ext } = load("tile-grid/grid.js", { game: { engine } });
const { floorNow, height, textRects } = ext.parts;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("the floor is under the furni and the door is where the player stands", () => {
  const floor = floorNow();
  assert.deepEqual(plain(floor.tiles), [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 1 }]);
  assert.deepEqual(plain(floor.tileAt(0, 1)), { x: 0, y: 1, z: 1, top: 2.5 });
  assert.equal(floor.tileAt(1, 1), null);
});

test("heights are short and a text is centred", () => {
  assert.deepEqual([height(0), height(1.5), height(1.2500001)], ["0", "1.5", "1.25"]);
  const rects = textRects("10", 100, 50);
  assert.equal(Math.min(...rects.map(([x]) => x)), 97);
  assert.equal(Math.max(...rects.map(([x, , width]) => x + width)), 104);
});
