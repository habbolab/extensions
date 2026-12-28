import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

test("heard words go after what is there, up to a full line", () => {
  const { joined } = load("dictate/dictate.js").ext.parts;
  assert.equal(joined("", " hello  there "), "hello there");
  assert.equal(joined(":tell Noor", "hi"), ":tell Noor hi");
  assert.equal(joined("", "word ".repeat(40)).length, 99);
  assert.equal(joined("x".repeat(100), "more"), "x".repeat(100));
});

test("a browser without speech to text gets nothing", () => {
  let commands = 0;
  const lab = load([]);
  lab.ext.ui = { command: () => commands++, menu: () => commands++ };
  lab.run("dictate/dictate.js");
  assert.equal(commands, 0);
});
