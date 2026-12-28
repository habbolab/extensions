import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const { parse, hex, readable, PRESETS, PARTS } = load("themes/colors.js").ext.parts;

test("a colour is read in the short and the long form, and nothing else", () => {
  assert.equal(parse("#fff"), 0xffffff);
  assert.equal(hex(parse("B0446E")), "#b0446e");
  for (const wrong of ["", "#12", "red", "#1234567", "rgb(1,2,3)"]) assert.equal(parse(wrong), null);
});

test("a colour that would hide the writing is moved until it can be read", () => {
  assert.ok(readable("title", 0xffffff) < 0xffffff);
  assert.ok(readable("button", 0) > 0x777777);
  assert.ok(readable("body", 0) > 0x999999);
});

test("the themes are worn as they are", () => {
  for (const theme of PRESETS) for (const [part] of PARTS) assert.equal(hex(readable(part, parse(theme[part]))), theme[part], `${theme.name} ${part}`);
});
