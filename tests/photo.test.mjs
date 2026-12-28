import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const take = (prepare, next) => {
  const { ext, wraps, failures } = load("../shared/photo.js");
  const seen = [];
  const canvas = { render: () => seen.push("draw") };
  ext.parts.forPhoto(() => prepare(seen));
  const engine = { getActiveRoomActiveCanvas: () => canvas };
  return { sent: wraps.get("RoomEngine.getRenderRoomMessage").call(engine, () => next(seen)), seen, failures };
};
const out = (seen) => (seen.push("out"), () => seen.push("back"));

test("a photo is made without what is local, which comes back after it", () => {
  const { sent, seen } = take(out, (seen) => (seen.push("photo"), "message"));
  assert.equal(sent, "message");
  assert.deepEqual(seen, ["out", "draw", "photo", "back", "draw"]);
});

test("with nothing local the photo is taken as the client does it", () => {
  assert.deepEqual(take(() => 0, (seen) => seen.push("photo")).seen, ["photo"]);
});

test("a photo that fails sends nothing and still puts everything back", () => {
  const { sent, seen, failures } = take(out, () => {
    throw new Error("broken");
  });
  assert.equal(sent, null);
  assert.deepEqual(seen, ["out", "draw", "back", "draw"]);
  assert.equal(failures.length, 1);
});
