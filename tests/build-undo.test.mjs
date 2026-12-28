import { test } from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const FILES = ["core", "room", "posters", "place", "history", "apply"].map((name) => `build-undo/${name}.js`);
const plain = (value) => JSON.parse(JSON.stringify(value));

function start() {
  const loaded = load(FILES, { game: { room: { id: 1, isOwner: true } } });
  const { parts } = loaded.ext;
  Object.assign(parts.room, { id: 1, complete: true });
  parts.history.room = 1;
  parts.room.floor.set(5, { id: 5, type: 7, name: "chair", x: 1, y: 1, z: 0, dir: 2, state: "0" });
  // What you send, and what the hotel says back.
  const sent = (name, ...args) => loaded.fire("out", name, { args });
  const update = (x, y, dir = 2) => {
    const data = { id: 5, type: 7, x, y, z: 0, dir: dir * 45 };
    loaded.fire("in", "ObjectUpdate", { values: { data } });
    loaded.hear("ObjectUpdate", { data });
  };
  const kinds = () => plain(parts.history.done.map(parts.kindOf));
  return { ...loaded, parts, send: sent, update, kinds, wire: loaded.sent };
}

test("a step is what you sent and the hotel then did", () => {
  const { parts, send, update, kinds } = start();
  update(2, 1);
  assert.deepEqual(kinds(), []);
  send("MoveObject", 5, 3, 1, 2);
  update(2, 1);
  assert.deepEqual(kinds(), []);
  update(3, 1);
  send("MoveObject", 5, 3, 1, 4);
  update(3, 1, 4);
  assert.deepEqual(kinds(), ["Moved", "Turned"]);
  assert.deepEqual([parts.history.done[0].before.x, parts.history.done[0].after.x], [2, 3]);
});

test("a furni that is taken away is a step, and somebody else's picking up is not", () => {
  const { parts, send, fire, hear, kinds } = start();
  const gone = () => {
    fire("in", "ObjectRemove", { values: { id: "5" } });
    hear("ObjectRemove", { id: "5" });
  };
  const chair = parts.room.floor.get(5);
  gone();
  assert.deepEqual(kinds(), []);
  parts.room.floor.set(5, chair);
  send("PickupObject", 2, 5, false);
  gone();
  assert.deepEqual(kinds(), ["Picked up"]);
});

test("nothing is recorded without rights", () => {
  const { send, update, kinds, oc } = start();
  oc.extension().game.room.isOwner = false;
  send("MoveObject", 5, 3, 1, 2);
  update(3, 1);
  assert.deepEqual(kinds(), []);
});

test("a step whose furni was changed since is dropped, and nothing is sent", async () => {
  const { parts, send, update, wire, toasts } = start();
  send("MoveObject", 5, 3, 1, 2);
  update(3, 1);
  update(4, 1);
  await parts.undo();
  assert.equal(wire.length, 0);
  assert.equal(parts.history.done.length, 0);
  assert.match(toasts[0], /changed since/);
});

test("nothing is undone in another room", async () => {
  const { parts, send, update, wire } = start();
  send("MoveObject", 5, 3, 1, 2);
  update(3, 1);
  parts.room.id = 2;
  await parts.undo();
  await settle();
  assert.equal(wire.length, 0);
  assert.equal(parts.history.done.length, 1);
});
