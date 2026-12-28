import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { load } from "./fake.mjs";

test("a dropdown picks what it shows, also when the list has changed since it was drawn", () => {
  const { context } = load([]);
  context.oc.class = () => ({});
  context.document.createElement = () => ({ getContext: () => ({}) });
  vm.runInContext(readFileSync(new URL("../shared/window.js", import.meta.url), "utf8"), context);
  let choices = [[1, "Muts"], [2, "Noor"]];
  let picked = 1;
  let select;
  const element = { selection: 0, populate: () => {}, addEventListener: (type, fn) => (select = fn) };
  const Menu = vm.runInContext("Menu", context);
  const menu = new Menu({ find: () => element }, "who", () => choices, { get: () => picked, set: (value) => (picked = value) });
  menu.show();
  choices = [[3, "Pompon"], ...choices];
  element.selection = 1;
  select();
  assert.equal(picked, 2);
});
