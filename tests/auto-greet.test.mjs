import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const start = (settings) => {
  const heard = new Map();
  const users = [];
  const said = [];
  const game = { me: { id: 1 }, room: { id: 5, users }, on: (name, fn) => heard.set(name, fn), say: (text) => said.push(text) };
  const { ext } = load("auto-greet/auto-greet.js", { game });
  Object.assign(ext.settings, { on: true, greeting: "{name} hi", mode: "chat", delay: 0, ...settings });
  const join = (name, id) => {
    const user = { id, name, kind: "user" };
    users.push(user);
    heard.get("userJoin")({ user });
  };
  return { said, join };
};

test("a name does not become a command of the hotel", async () => {
  const { said, join } = start();
  join(":pickall", 2);
  join("Noor", 3);
  await settle(30);
  assert.deepEqual(said, ["Noor hi"]);
});
