import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const data = { getFloorItemDataByName: () => ({ id: 7 }), getFloorItemData: () => ({ fullName: "chair" }) };
  return load(["core.js", "room.js", "posters.js", "place.js"].map((name) => `room-tools/${name}`), { game: { engine: { sessionDataManager: data }, room: { id: 1 } } });
};

test("what waits for its turn is not sent after Stop", async () => {
  const { ext, sent } = start();
  const { run, send, stop } = ext.parts;
  await run("Moving", [], async () => {
    await send("move", "MoveObject", 1);
    const next = send("move", "MoveObject", 2);
    stop();
    await next;
  });
  assert.equal(sent.length, 1);
});

test("furni of another room is not taken for one that was placed", () => {
  const { ext, hear } = start();
  const { Placer, room } = ext.parts;
  hear("RoomReady", { roomId: 1 });
  const placer = new Placer();
  hear("RoomReady", { roomId: 2 });
  room.floor.set(9, { id: 9, type: 7, x: 3, y: 3 });
  assert.equal(placer.stray({ name: "chair", x: 3, y: 3 }), null);
});
