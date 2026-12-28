import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const files = ["here", "sheet", "rules", "duty"].map((name) => `agency-desk/${name}.js`);
const start = () => {
  const users = [];
  const room = { id: 9, users };
  const loaded = load(files, { game: { room, me: { name: "Muts" } } });
  return { ...loaded, parts: loaded.ext.parts, room, users };
};
const noor = { id: 2, name: "Noor", figure: "hr-1-1.ch-635-70.lg-716-66", kind: "user" };
const MINUTE = 60_000;

test("a rank is checked, and what was not read is not called missing or met", () => {
  const { parts } = start();
  const rank = { name: "Recruit", motto: "mpa", badges: ["NL001"], banned: ["ADM"], group: "Police", clothes: parts.clothesOf(noor.figure), colours: true, publicProfile: true, onlineShown: true };
  const unread = parts.check(rank, { motto: "MPA | R", figure: noor.figure, badges: null, profile: null });
  assert.equal(parts.verdict(rank, unread), "Not read yet");
  const read = parts.check(rank, { motto: "MPA | R", figure: "ch-635-71.lg-716-66", badges: ["nl001", "ADM"], profile: { group: "police", hidden: false, online: 2 } });
  assert.deepEqual(plain(read.filter(({ ok }) => !ok).map(({ what }) => what)), ["Not allowed", "Shirt", "Online time"]);
  rank.colours = false;
  assert.equal(parts.check(rank, { motto: "", figure: "ch-635-71.lg-716-66", badges: [], profile: null }).find(({ what }) => what === "Shirt").ok, true);
});

test("a rules file is taken whole or not at all", () => {
  const { parts } = start();
  parts.addRank();
  parts.change({ clothes: parts.clothesOf(noor.figure) });
  parts.rules.script = ["Hello {name}"];
  const good = parts.writeRules();
  assert.deepEqual(plain(parts.readRules(good)), plain({ ranks: parts.rules.ranks, script: parts.rules.script }));
  const broken = (change) => {
    const file = JSON.parse(good);
    change(file);
    return JSON.stringify(file);
  };
  for (const source of [
    "nope",
    " ".repeat(70_000),
    broken((file) => (file.extra = 1)),
    broken((file) => (file.version = 2)),
    broken((file) => (file.ranks[0].badges = ["<x>"])),
    broken((file) => (file.ranks[0].publicProfile = "yes")),
    broken((file) => file.ranks.push(file.ranks[0])),
    broken((file) => (file.ranks[0].clothes.zz = { set: 1, colours: [] })),
    broken((file) => (file.ranks[0].clothes.ch.set = -1)),
    good.replace('"clothes": {', '"clothes": {"__proto__": {"set":1,"colours":[]},'),
    broken((file) => (file.script = ["x".repeat(101)])),
    broken((file) => (file.script = ["two\nlines"])),
  ])
    assert.throws(() => parts.readRules(source), undefined, source.slice(0, 80));
});

test("a station is done after its minutes and breaks off after too long away", () => {
  const { parts, users, toasts } = start();
  users.push(noor);
  parts.duty.minutes = 15;
  assert.equal(parts.startStation(noor, 1000), true);
  assert.equal(parts.startStation(noor, 1000), false);
  users.length = 0;
  parts.sync(1000 + 5 * MINUTE);
  parts.sync(1000 + 9 * MINUTE);
  users.push(noor);
  parts.sync(1000 + 10 * MINUTE);
  parts.sync(1000 + 20 * MINUTE);
  assert.equal(parts.duty.stations[0].state, "done");
  assert.equal(toasts.length, 1);
  parts.startStation(noor, 1000);
  users.length = 0;
  parts.sync(1000 + MINUTE);
  users.push(noor);
  parts.sync(1000 + 7 * MINUTE);
  assert.equal(parts.duty.stations[0].state, "broken");
  assert.equal(parts.served(parts.duty.stations[0], 1000 + 7 * MINUTE), MINUTE);
});

test("attendance only counts what was seen, also after the client was closed", () => {
  const { parts, users, room } = start();
  users.push(noor);
  parts.startRecord(1000);
  parts.sync(1000 + 2 * MINUTE);
  room.id = 10;
  parts.sync(1000 + 3 * MINUTE);
  parts.sync(20 * MINUTE);
  assert.equal(parts.served(parts.duty.record.people[2], 20 * MINUTE), 3 * MINUTE);
  room.id = 9;
  parts.sync(21 * MINUTE);
  parts.sync(22 * MINUTE);
  parts.restore();
  assert.equal(parts.served(parts.duty.record.people[2], 90 * MINUTE), 4 * MINUTE);
  parts.stopRecord(90 * MINUTE);
  assert.match(parts.recordCsv(), /"Noor",.*,4,"Room 9","Muts"/);
});

test("one press says one line, and never a command", () => {
  const said = [];
  const { ext, toasts, context } = load(files, { game: { room: { id: 9, users: [] }, say: (line) => said.push(line) } });
  Object.assign(ext.parts, { xml: {}, seen: Object.assign({ person: null }, { watch: () => {} }) });
  vm.runInContext(`(function () {\n${readFileSync(new URL("../extensions/agency-desk/training.js", import.meta.url), "utf8")}\n})();`, context);
  const parts = ext.parts;
  parts.sayStep();
  parts.rules.script = ["Hello {name}", "Welcome", ":pickall", "{rank}"];
  parts.sayStep();
  parts.seen.person = noor;
  parts.run.at = 1;
  parts.sayStep();
  parts.sayStep();
  parts.run.at = 3;
  parts.sayStep();
  assert.deepEqual(plain([said, toasts]), [["Welcome"], ["Choose who you train", "This line can not be said", "This line can not be said"]]);
});
