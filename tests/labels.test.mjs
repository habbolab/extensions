import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => load("labels/labels.js").ext.parts;
const plain = (value) => JSON.parse(JSON.stringify(value));
const noor = { id: 2, name: "Noor", figure: "hd-180-1" };

test("somebody added by name gets an id once seen, and keeps the label under a new name", () => {
  const parts = start();
  const person = parts.addPerson({ name: " noor " });
  assert.equal(parts.addPerson({ name: "Noor" }), person);
  parts.learn([noor]);
  parts.learn([{ ...noor, name: "Noortje" }]);
  assert.equal(parts.kept.people.length, 1);
  assert.equal(parts.kept.people[0].name, "Noortje");
  assert.equal(parts.personOf({ id: 3, name: "Noortje" }), undefined);
});

test("a label of their own or of a group goes before that of friends", () => {
  const parts = start();
  const friends = new Set(["noor"]);
  assert.equal(parts.labelOf(noor, friends), null);
  parts.putGroup(parts.kept.groups[0], { on: true });
  assert.equal(parts.labelOf(noor, friends).text, "Friend");
  parts.put(parts.addPerson(noor), { text: "Builder" });
  assert.equal(parts.labelOf(noor, friends).text, "Builder");
  const crew = parts.addGroup("Crew");
  parts.put(parts.kept.people[0], { group: crew.id });
  assert.deepEqual(plain(parts.labelOf(noor, friends)), { text: "Crew", colour: crew.colour });
  parts.putGroup(crew, { on: false });
  assert.equal(parts.labelOf(noor, friends), null);
});

test("removing a group keeps its people, and friends stays", () => {
  const parts = start();
  const crew = parts.addGroup("Crew");
  parts.put(parts.addPerson(noor), { group: crew.id });
  parts.removeGroup(crew);
  parts.removeGroup(parts.kept.groups[0]);
  assert.equal(parts.kept.people[0].group, "");
  assert.deepEqual(plain(parts.kept.groups.map(({ id }) => id)), ["friends"]);
});
