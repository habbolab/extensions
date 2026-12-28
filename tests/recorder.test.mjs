import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const gifOf = () => load("recorder/gif.js").ext.parts.gifOf;

// Reads a GIF back: [{ delay, pixels }] with the pixels of the whole picture after each frame.
function read(parts) {
  const bytes = Buffer.concat(parts.map((part) => Buffer.from(part)));
  assert.equal(bytes.toString("latin1", 0, 6), "GIF89a");
  const [width, height] = [bytes.readUInt16LE(6), bytes.readUInt16LE(8)];
  const screen = new Array(width * height).fill(0);
  const frames = [];
  let at = 13;
  let delay = 0;
  const blocks = () => {
    const data = [];
    while (bytes[at]) {
      data.push(...bytes.subarray(at + 1, at + 1 + bytes[at]));
      at += bytes[at] + 1;
    }
    at++;
    return data;
  };
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      if (bytes[at + 1] === 0xf9) delay = bytes.readUInt16LE(at + 4);
      at += 2;
      blocks();
      continue;
    }
    assert.equal(bytes[at], 0x2c);
    const [x, y, w, h] = [1, 3, 5, 7].map((from) => bytes.readUInt16LE(at + from));
    const palette = bytes.subarray(at + 10, at + 10 + 768);
    at += 10 + 768 + 1;
    unpack(blocks()).forEach((index, place) => {
      if (index) screen[(y + Math.floor(place / w)) * width + x + (place % w)] = palette.readUIntBE(index * 3, 3);
    });
    assert.ok(y + h <= height);
    frames.push({ delay, pixels: [...screen] });
  }
  return frames;
}
function unpack(data) {
  let [size, table, before, held, bits] = [9, [], null, 0, 0];
  const reset = () => {
    table = Array.from({ length: 258 }, (_, code) => [code]);
    [size, before] = [9, null];
  };
  const out = [];
  reset();
  for (const byte of data) {
    held |= byte << bits;
    bits += 8;
    while (bits >= size) {
      const code = held & ((1 << size) - 1);
      held >>>= size;
      bits -= size;
      if (code === 257) return out;
      if (code === 256) {
        reset();
        continue;
      }
      const entry = table[code] ?? [...before, before[0]];
      assert.ok(code <= table.length);
      out.push(...entry);
      if (before && table.length < 4096) table.push([...before, entry[0]]);
      if (table.length === 1 << size && size < 12) size++;
      before = entry;
    }
  }
  return out;
}

const rgba = (colours) => Uint8Array.from(colours.flatMap((colour) => [colour >> 16, (colour >> 8) & 255, colour & 255, 255]));

test("a gif gives back its frames, what changed, and how long each was seen", () => {
  const gif = gifOf()(3, 2);
  const first = [0x102030, 0x102030, 0xffffff, 0, 0xff0000, 0x102030];
  const second = [...first];
  second[4] = 0x00ff00;
  gif.add(rgba(first), 0);
  gif.add(rgba(first), 100);
  gif.add(rgba(second), 205);
  const frames = read(gif.end(500));
  assert.deepEqual(frames.map(({ delay }) => delay), [21, 29]);
  assert.deepEqual(frames.map(({ pixels }) => pixels), [first, second]);
});

test("a large picture survives a full code table", () => {
  const [width, height] = [200, 100];
  let seed = 1;
  const next = () => (seed = (seed * 48271) % 2147483647);
  const colours = Array.from({ length: width * height }, () => [0, 0x808080, 0xffffff, 0xc0392b][next() % 4]);
  const gif = gifOf()(width, height);
  gif.add(rgba(colours), 0);
  assert.deepEqual(read(gif.end(1000))[0].pixels, colours);
});

test("more than 255 colours are brought down to colours near them", () => {
  const colours = Array.from({ length: 1024 }, (_, at) => ((at % 32) << 19) | ((at >> 5) << 11));
  const gif = gifOf()(32, 32);
  gif.add(rgba(colours), 0);
  const [{ pixels }] = read(gif.end(100));
  assert.ok(new Set(pixels).size <= 255);
  const off = pixels.map((colour, at) => Math.max(...[16, 8, 0].map((shift) => Math.abs(((colour >> shift) & 255) - ((colours[at] >> shift) & 255)))));
  assert.ok(Math.max(...off) <= 24, `${Math.max(...off)}`);
});

test("a pan goes from one side of the room to the other", () => {
  const { panRoute, glide } = load("recorder/camera.js").ext.parts;
  const wide = panRoute({ left: -500, right: 1500, top: 100, bottom: 500 }, 1000, 600);
  assert.deepEqual(JSON.parse(JSON.stringify(wide)), { from: { x: 500, y: 0 }, to: { x: -500, y: 0 } });
  const high = panRoute({ left: 0, right: 1000, top: -200, bottom: 800 }, 1000, 600);
  assert.deepEqual([high.from.y, high.to.y], [200, -200]);
  assert.deepEqual([glide(0), glide(0.5).toFixed(2), glide(1), glide(2)], [0, "0.50", 1, 1]);
});

test("the camera glides after an avatar and is given back", () => {
  const canvas = { screenOffsetX: 10, screenOffsetY: 20, scale: 1, _canvasWidth: 800, _canvasHeight: 600, getId: () => 1 };
  const synced = [];
  const engine = {
    getActiveRoomActiveCanvas: () => canvas,
    getRoomCanvas: () => canvas,
    getRoomObjectScreenLocation: () => ({ x: canvas.screenOffsetX + 700, y: canvas.screenOffsetY + 340 }),
    syncRoomCameraLocationToCanvasOffset: (id) => synced.push(id),
  };
  const { ext, oc, wraps } = load("recorder/camera.js", { game: { engine, room: { id: 7 } } });
  oc.class = () => ({ OBJECT_CATEGORY_USER: 100 });
  ext.wrap = (type, method, fn) => (wraps.set(`${type}.${method}`, fn), () => wraps.delete(`${type}.${method}`));
  const camera = ext.parts.takeCamera({ mode: "follow", user: 0, seconds: 10 });
  assert.ok(wraps.has("RoomEngine.updateRoomCamera"));
  for (let time = 0; time < 100; time++) camera.step(time * 100, 100);
  assert.ok(Math.abs(canvas.screenOffsetX - (400 - 700)) <= 1, `${canvas.screenOffsetX}`);
  camera.release();
  assert.deepEqual([canvas.screenOffsetX, canvas.screenOffsetY, synced, wraps.size], [10, 20, [7], 0]);
});

test("a zoom made while recording keeps the same place in the middle", () => {
  const canvas = { screenOffsetX: 10, screenOffsetY: 20, scale: 1, _canvasWidth: 800, _canvasHeight: 600, getId: () => 1 };
  const engine = { getActiveRoomActiveCanvas: () => canvas, getRoomCanvas: () => canvas, syncRoomCameraLocationToCanvasOffset: () => {} };
  const { ext } = load("recorder/camera.js", { game: { engine, room: { id: 7 } } });
  ext.wrap = () => () => {};
  const camera = ext.parts.takeCamera({ mode: "still", seconds: 10 });
  canvas.scale = 2;
  camera.release();
  assert.deepEqual([canvas.screenOffsetX, canvas.screenOffsetY], [-380, -260]);
});
