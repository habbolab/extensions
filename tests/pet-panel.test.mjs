import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const start = () => {
  const said = [];
  const owners = { 1: 7, 2: 8 };
  const game = {
    me: { id: 7 },
    room: { id: 100, users: [{ id: 51, index: 1, name: "Pompon", kind: "pet" }, { id: 52, index: 2, name: "Other", kind: "pet" }] },
    session: { userDataManager: { getUserDataByIndex: (index) => ({ ownerId: owners[index], petLevel: 4 }) } },
    say: (words) => said.push(words),
  };
  return { ...load("pet-panel/pets.js", { game }), game, said };
};

test("only your own pets are listed", () => {
  const { ext } = start();
  assert.deepEqual([...ext.parts.pets().map((pet) => [pet.name, pet.level].join(" "))], ["Pompon 4"]);
});

test("one click says one command, only in the room it was shown for", () => {
  const { ext, game, said } = start();
  const { command } = ext.parts;
  assert.equal(command(99, 51, "Sit"), false);
  assert.equal(command(100, 52, "Sit"), false);
  assert.equal(command(100, 51, "Sit"), true);
  assert.equal(command(100, 51, "Down"), false);
  game.room = null;
  assert.equal(command(100, 51, "Down"), false);
  assert.deepEqual(said, ["Pompon Sit"]);
});

test("the answer to its own question is kept from the game, any other is not", async () => {
  const { ext, fire } = start();
  ext.packets.send = () => {};
  ext.setTimeout = (fn) => {
    const timer = setTimeout(fn, 50);
    return () => clearTimeout(timer);
  };
  assert.equal(fire("in", "PetInfo", { values: { petId: 51 } }).blocked, false);
  ext.parts.wantInfo(51);
  assert.equal(fire("in", "PetInfo", { values: { petId: 52 } }).blocked, false);
  assert.equal(fire("in", "PetInfo", { values: { petId: 51, energy: 9 } }).blocked, true);
  await settle(20);
  assert.equal(ext.parts.info.get(51).energy, 9);
});
