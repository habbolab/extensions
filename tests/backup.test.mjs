import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const { readBackup, writeBackup, pack, unpack, quiet, acts, leaveOut, same } = load("backup/file.js").ext.parts;
const entry = (more) => ({ id: "labels", name: "Labels", storage: { state: { next: 2 } }, ...more });
const file = (...entries) => writeBackup(entries, new Date(0));
const json = (value) => JSON.stringify(value);

test("what is written is read back", () => {
  const log = entry({ id: "activity-log", database: { events: [{ id: 1, account: 2, text: "hi" }], people: [{ account: 2, id: 3 }] } });
  assert.equal(json(readBackup(file(entry(), log)).extensions), json([entry(), log]));
});

test("anything that is not a whole backup is refused", () => {
  const wrong = [
    "",
    "[]",
    '{"format":"other"}',
    json({ ...JSON.parse(file()), version: 2 }),
    json({ ...JSON.parse(file()), extra: 1 }),
    file(entry({ id: "../x" })),
    file(entry(), entry()),
    file(entry({ storage: [] })),
    file(entry({ run: "code" })),
    file(entry({ database: { anything: [] } })),
    file(entry({ id: "room-tools", database: { other: [] } })),
    file(entry({ id: "room-tools", database: { records: [{ name: "no id" }] } })),
    file(entry()).replace('"next":2', '"__proto__":{"a":1}'),
  ];
  for (const text of wrong) assert.throws(() => readBackup(text), undefined, text.slice(0, 80));
});

test("kinds that JSON does not know survive", () => {
  const record = { id: "a", at: new Date(5), set: new Set([1]), map: new Map([["a", [2]]]), bytes: new Uint8Array([3, 4]), odd: { $kind: "mine" } };
  const back = unpack(JSON.parse(json(pack(record))));
  assert.equal(back.at.getTime(), 5);
  assert.equal([...back.set].join(), "1");
  assert.equal(back.map.get("a")[0], 2);
  assert.equal([...back.bytes].join(), "3,4");
  assert.equal(back.odd.$kind, "mine");
});

test("what acts on its own comes in off and keys stay here", () => {
  assert.equal(quiet("packet-triggers", { rules: [{ on: true }] }).rules[0].on, false);
  const script = quiet("script-pad", { scripts: [{ auto: true, trusted: true }] }).scripts[0];
  assert.equal(script.auto || script.trusted, false);
  assert.equal(quiet("auto-greet", { settings: { on: true } }).settings.on, false);
  assert.equal(acts(entry()), false);
  const options = leaveOut("translate", { options: { to: "nl", key: "secret", agreed: "x", server: true } }).options;
  assert.equal(json(options), json({ to: "nl" }));
});

test("the order of the keys does not make data different", () => {
  assert.ok(same({ storage: { a: 1, b: 2 } }, { storage: { b: 2, a: 1 } }));
  assert.ok(!same({ storage: { a: 1 } }, { storage: { a: 2 } }));
});
