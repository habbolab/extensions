import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const effects = new Map();
let playing = false;
const engine = { activeRoomId: 1, getActiveRoomIsPlayingGame: () => playing, getRoomObject: (room, index) => ({ getModel: () => ({ getNumber: () => effects.get(index) }) }) };
const room = { controllerLevel: 1, users: [{ index: 3 }], furni: [{ id: 1, className: "chair", z: 0 }, { id: 2, className: "shelf", z: 1 }], wallItems: [{ id: 2, className: "poster", wall: true }] };
const loaded = load([], { game: { room, engine } });
let drawing = false;
loaded.ext.parts = { forPhoto: () => {}, leaveOut: () => ((drawing = true), () => (drawing = false)) };
loaded.run("xray/peel.js");
const { choice, apply, why } = loaded.ext.parts;

test("hides by height and type, and everything comes back when off", () => {
  choice.height = 1;
  assert.equal(apply(true), 1);
  choice.types = ["poster"];
  assert.equal(apply(true), 2);
  assert.ok(drawing);
  assert.equal(apply(false), 0);
  assert.ok(!drawing);
});

test("does nothing without rights or during a game", () => {
  room.controllerLevel = 0;
  assert.equal(why(), "No rights in this room");
  assert.equal(apply(true), 0);
  room.controllerLevel = 1;
  playing = true;
  assert.equal(why(), "Not during a game");
  playing = false;
  effects.set(3, 34);
  assert.equal(apply(true), 0);
  effects.clear();
  assert.equal(apply(true), 2);
});
