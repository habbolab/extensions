import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

test("a file is named after the room and the time", () => {
  const { ext } = load("photo-studio/capture.js");
  const { fileName, fileSize } = ext.parts;
  assert.match(fileName("Neon Arcade!", "png"), /^Neon-Arcade-\d{4}-\d\d-\d\d-\d{6}\.png$/);
  assert.match(fileName("???", "png"), /^room-/);
  assert.equal(fileSize({ size: 100 }), "1 KB");
  assert.equal(fileSize({ size: 3 * 1024 * 1024 }), "3.0 MB");
});

test("the colours are those the client would paint, and none outside a room", () => {
  const { ext, wraps } = load("photo-studio/capture.js", { game: { room: { id: 5 } } });
  assert.equal(ext.parts.roomColours().over, 0xffffff);
  const fill = (wrapper, colour) => {
    const pen = wrapper.getDisplayObject().graphics;
    pen.clear();
    pen.beginFill(colour);
  };
  const desktop = {
    roomSession: { roomId: 5 },
    roomOverlayColor: 0x335577,
    fillBackgroundColorizer: (wrapper) => ((wrapper.visible = true), fill(wrapper, 0x102030)),
    fillColorizer: fill,
  };
  wraps.get("RoomDesktop.updateColor").call(desktop, () => {});
  assert.deepEqual({ ...ext.parts.roomColours() }, { back: 0x102030, over: 0x335577 });
  desktop.fillBackgroundColorizer = (wrapper) => (wrapper.visible = false);
  assert.equal(ext.parts.roomColours().back, 0);
});

test("walls are taken out and put back as they were", () => {
  const { ext, oc } = load(["photo-studio/capture.js", "photo-studio/snapshot.js"]);
  oc.class = () => ({ TYPE_WALL: 1, TYPE_FLOOR: 2, TYPE_LANDSCAPE: 3 });
  const sprites = [{ planeId: 1, visible: true }, { planeId: 2, visible: true }, { planeId: 3, visible: false }];
  const room = {
    _planeTypeVisibilities: [false, true, true, false],
    _planes: [{ uniqueId: 1, type: 2 }, { uniqueId: 2, type: 1 }, { uniqueId: 3, type: 3 }],
    spriteCount: 3,
    getSprite: (at) => sprites[at],
    updatePlaneTypeVisibilities(floor, wall, landscape) {
      Object.assign(this._planeTypeVisibilities, { 2: floor, 1: wall, 3: landscape });
    },
  };
  const show = ext.parts.hideWalls(room);
  assert.deepEqual(sprites.map((sprite) => sprite.visible), [true, false, false]);
  assert.deepEqual(room._planeTypeVisibilities, [false, false, true, false]);
  show();
  assert.deepEqual(sprites.map((sprite) => sprite.visible), [true, true, false]);
  assert.deepEqual(room._planeTypeVisibilities, [false, true, true, false]);
});
