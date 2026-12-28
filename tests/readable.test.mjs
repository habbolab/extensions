import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const lab = load([]);
  lab.ext.parts = { options: { colours: "", still: false, watch: () => {} } };
  lab.run("readable/colours.js");
  return lab;
};

test("the colour-blind aid leaves greys as they are", () => {
  const { ext } = start();
  for (const kind of ["protan", "deutan", "tritan"]) {
    const matrix = ext.parts.matrixOf(kind);
    assert.equal(matrix.length, 20);
    for (let row = 0; row < 3; row++) assert.ok(Math.abs(matrix.slice(row * 5, row * 5 + 3).reduce((sum, v) => sum + v) - 1) < 0.001, `${kind} row ${row}`);
    assert.deepEqual([...matrix.slice(15)], [0, 0, 0, 1, 0]);
  }
});

test("reduced motion only changes things while it is on", () => {
  const lab = start();
  lab.oc.class = () => undefined;
  lab.run("readable/motion.js");
  const camera = lab.wraps.get("RoomCamera.update");
  let snap = 0;
  camera((delta, distance) => (snap = distance), 1, 8);
  assert.equal(snap, 8);
  lab.ext.parts.options.still = true;
  camera((delta, distance) => (snap = distance), 1, 8);
  assert.equal(snap, 1e9);
});

test("large letters go back to the usual size", () => {
  const lab = load([]);
  lab.run("readable/bubble.js");
  class Chat {
    get chatFontSizeScale() {
      return 1.15;
    }
  }
  const chat = new Chat();
  let factor = 1.5;
  lab.ext.id = "readable";
  const { redraw } = lab.ext.parts.chatBubbles({ rank: 2, scale: () => factor });
  lab.wraps.get("ChatFlowStage.update").call({ _component: chat }, () => {});
  assert.equal(chat.chatFontSizeScale, 1.15 * 1.5);
  chat.ocPlain = true;
  assert.equal(chat.chatFontSizeScale, 1.15);
  chat.ocPlain = false;
  factor = 1;
  redraw();
  assert.equal(chat.chatFontSizeScale, 1.15);
  assert.ok(!Object.hasOwn(chat, "chatFontSizeScale"));
});
