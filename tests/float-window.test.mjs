import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const events = new Map();
  const lab = load([], { game: { on: (name, fn) => events.set(name, fn) } });
  lab.ext.parts = { newCanvas: () => ({ style: {} }) };
  lab.run("float-window/float.js");
  return { ...lab, events };
};

test("the picture is cut to the part of the room on the screen", () => {
  const { cropOf } = start().ext.parts;
  assert.deepEqual([...cropOf({ left: -50, top: 40, right: 500, bottom: 900 }, 800, 600)], [0, 40, 500, 560]);
  assert.deepEqual([...cropOf(null, 800, 600)], [0, 0, 800, 600]);
  assert.deepEqual([...cropOf({ left: 900, top: 0, right: 1200, bottom: 100 }, 800, 600)], [0, 0, 800, 600]);
});

test("chat lines are plain words, the last four, gone with the room", () => {
  const { ext, events } = start();
  const say = (text, type = "chat") => events.get("message")({ type, user: { name: "Noor" }, text });
  say("@red@ <b>hello</b>");
  assert.equal(ext.parts.said()[0].text, "hello");
  for (const word of ["a", "b", "c", "d"]) say(word, "whisper");
  assert.deepEqual(ext.parts.said().map(({ text }) => text).join(), "a,b,c,d");
  assert.ok(ext.parts.said()[0].whisper);
  events.get("roomLeave")();
  assert.equal(ext.parts.said().length, 0);
});
