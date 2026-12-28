import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInContext } from "node:vm";
import { load } from "./fake.mjs";

const run = (context, file) => runInContext(`(function () {\n${readFileSync(new URL(`../extensions/controller/${file}`, import.meta.url), "utf8")}\n})();`, context);
function start() {
  const frames = [];
  const done = [];
  const listeners = {};
  const all = load([], { game: { me: { id: 1, x: 5, y: 5, dir: 2 }, room: { id: 1 }, session: {}, engine: { activeRoomId: 1, getRoomCanvasIsFlipped: () => false, getFurniStackingHeightMap: () => null, isMoveBlocked: () => false } } });
  const { context, ext } = all;
  ext.listen = (_, type, fn) => (listeners[type] = fn);
  ext.game.walk = (x, y) => done.push(["walk", x, y]);
  ext.game.wave = () => done.push(["wave"]);
  const pad = { index: 0, connected: true, id: "Pad (Vendor: 1)", axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
  let plugged = null;
  let focus = true;
  Object.assign(context, { navigator: { getGamepads: () => [plugged] }, requestAnimationFrame: (fn) => frames.push(fn), cancelAnimationFrame: () => frames.splice(0) });
  context.document.hasFocus = () => focus;
  for (const file of ["steps.js", "actions.js", "pad.js"]) run(context, file);
  const plug = (on = true) => ((plugged = on ? pad : null), listeners[on ? "gamepadconnected" : "gamepaddisconnected"]());
  const frame = () => frames.splice(0).forEach((fn) => fn());
  const press = (at, on = true) => ((pad.buttons[at] = { pressed: on }), frame());
  const blur = () => ((focus = false), listeners.blur());
  const back = () => ((focus = true), listeners.focus());
  return { ...all, pad, frames, done, plug, frame, press, blur, back, parts: ext.parts };
}

test("the stick points one of eight ways, and not when it barely moves", () => {
  const { parts } = start();
  const ways = (x, y) => [...parts.stickWays(x, y)].join();
  assert.equal(ways(0.2, -0.3), "");
  assert.equal(ways(0, -1), "up");
  assert.equal(ways(0.7, -0.7), "right,up");
  assert.equal(ways(-1, 0.2), "left");
});

test("the controller is only read while it is there and the game has the focus", () => {
  const { frames, plug, blur, back, parts } = start();
  assert.equal(frames.length, 0);
  plug();
  assert.equal(frames.length, 1);
  assert.equal(parts.status.name, "Pad");
  blur();
  assert.equal(frames.length, 0);
  back();
  assert.equal(frames.length, 1);
  plug(false);
  assert.equal(frames.length, 0);
});

test("a button does its thing once for each press, and not for one held on the way back", () => {
  const { done, plug, press, blur, back, pad } = start();
  plug();
  press(1);
  press(1);
  press(1, false);
  press(1);
  assert.deepEqual(done, [["wave"], ["wave"]]);
  blur();
  pad.buttons[1] = { pressed: true };
  back();
  press(1);
  assert.equal(done.length, 2);
});

test("the d-pad walks two tiles ahead and stops at the next one", () => {
  const { done, plug, press } = start();
  plug();
  press(15);
  press(15, false);
  assert.deepEqual(done, [["walk", 7, 3], ["walk", 6, 4]]);
});
