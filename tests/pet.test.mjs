import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const parts = () => load("pet/steps.js").ext.parts;
const floor = (w, h, gone = []) => new Map(Array.from({ length: w * h }, (_, n) => `${n % w},${Math.floor(n / w)}`).filter((at) => !gone.includes(at)).map((at) => [at, 0]));

test("a companion walks to the tile you left, round what is in the way, and stops next to you", () => {
  const { toward, apart } = parts();
  const tiles = floor(6, 6, ["2,0", "2,1", "2,2", "2,3", "2,4"]);
  const you = { x: 4, y: 0 };
  let at = { x: 0, y: 0 };
  let steps = 0;
  for (let next = toward(tiles, at, you, { x: 3, y: 0 }); next; next = toward(tiles, at, you, { x: 3, y: 0 })) {
    assert.ok(apart(at, next) === 1 && tiles.has(`${next.x},${next.y}`) && !next.jump);
    at = next;
    assert.ok(++steps < 20);
  }
  assert.equal(apart(at, you), 1);
});

test("it steps off your tile, and jumps when there is no way on foot", () => {
  const { toward } = parts();
  const you = { x: 2, y: 2 };
  assert.ok(toward(floor(5, 5), you, you));
  const cut = toward(floor(5, 5, ["1,0", "1,1", "1,2", "1,3", "1,4"]), { x: 0, y: 0 }, { x: 3, y: 2 });
  assert.equal(cut.jump, true);
  assert.equal(toward(floor(1, 1), { x: 0, y: 0 }, { x: 0, y: 0 }), null);
});

test("it looks the way it goes and does what you do, with what its kind knows", () => {
  const { facing, mood } = parts();
  const from = { x: 1, y: 1 };
  assert.deepEqual([[1, 0], [2, 0], [2, 1], [1, 2], [0, 1]].map(([x, y]) => facing(from, { x, y })), [0, 1, 2, 4, 6]);
  const dog = ["std", "sit", "lay", "mv", "jmp"];
  assert.equal(mood({ posture: "sit" }, dog), "sit");
  assert.equal(mood({ posture: "std", dancing: true }, dog), "jmp");
  assert.equal(mood({ posture: "std", idle: true }, ["std", "slp"]), "slp");
  assert.equal(mood({ posture: "lay" }, ["std"]), "std");
});
