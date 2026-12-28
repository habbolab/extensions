import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const key = (code, value, held = {}) => ({ code, key: value, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...held });

test("a hotkey has a modifier or is an F key, so typing is never one", () => {
  const { comboOf } = load("toolbar/keys.js").ext.parts;
  assert.equal(comboOf(key("KeyW", "w")), "");
  assert.equal(comboOf(key("KeyW", "W", { shiftKey: true })), "");
  assert.equal(comboOf(key("KeyW", "∑", { altKey: true })), "Alt+W");
  assert.equal(comboOf(key("Digit1", "1", { ctrlKey: true, shiftKey: true })), "Ctrl+Shift+1");
  assert.equal(comboOf(key("F8", "F8")), "F8");
  assert.equal(comboOf(key("ControlLeft", "Control", { ctrlKey: true })), "");
  assert.equal(comboOf(key("KeyV", "v", { metaKey: true })), "");
  assert.equal(comboOf({ ...key("KeyQ", "@", { ctrlKey: true, altKey: true }), getModifierState: (name) => name === "AltGraph" }), "");
});
