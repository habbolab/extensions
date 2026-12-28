import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => load(["command-palette/launch.js", "command-palette/search.js"]).ext.parts;
const item = (key, name, kind, more = "") => ({ key, name, kind, more });
const ITEMS = [
  item("a", "Room tools", "Open", ":roomtools"),
  item("b", "Friends", "Open", ":friends"),
  item("c", "Tool shed", "Room"),
  item("d", "Café chair", "Catalog"),
  item("e", "Turn off Friends", "Extension"),
];

test("every word has to match, and the start of a name counts most", () => {
  const { search } = start();
  assert.equal(search(ITEMS, "tool").map((found) => found.key).join(), ["c", "a"].join());
  assert.equal(search(ITEMS, "room tool").map((found) => found.key).join(), "a");
  assert.equal(search(ITEMS, "friends").map((found) => found.key).join(), ["b", "e"].join());
  assert.equal(search(ITEMS, "cafe").map((found) => found.key).join(), ["d"].join());
  assert.equal(search(ITEMS, "tool friends").length, 0);
});

test("without a search what was used last comes first, then the windows", () => {
  const { search, remembered } = start();
  const recent = remembered(remembered(["gone"], "c"), "b");
  assert.equal(recent.join(), "b,c,gone");
  assert.equal(search(ITEMS, "", recent).map((found) => found.key).join(), ["b", "c", "a"].join());
});

test("a command is found in a description, a time or an address is not", () => {
  const { commandsIn } = start();
  assert.equal(commandsIn("Open with :order and :mod.").join(" "), ":order :mod");
  assert.equal(commandsIn("At 12:30, see https://habbo.nl and note: this").length, 0);
});
