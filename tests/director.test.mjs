import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const shotsOf = () => load("director/shots.js").ext.parts;

test("a shot takes the nearest zoom, and each shot has its own time", () => {
  const { newShot, seconds, shotAt } = shotsOf();
  assert.equal(newShot({ x: 1, y: 2 }, 130).zoom, 150);
  assert.equal(newShot({ x: 1, y: 2 }, 900).zoom, 300);
  const shots = [newShot(null, 100), { ...newShot(null, 100), glide: 0, hold: 1 }];
  assert.equal(seconds(shots), 6);
  assert.deepEqual([0, 4999, 5000, 5999, 6000].map((time) => shotAt(shots, time)), [0, 0, 1, 1, -1]);
});

test("shots can be changed, moved up and removed", () => {
  const { setShots, shotsOf: of, earlier, changeShot, removeShot } = shotsOf();
  setShots(1, [{ text: "a" }, { text: "b" }]);
  assert.equal(earlier(1, 0), 0);
  assert.equal(earlier(1, 1), 0);
  changeShot(1, 0, { text: "c" });
  removeShot(1, 1);
  assert.equal(of(1).map((shot) => shot.text).join(), "c");
  assert.equal(of(2).length, 0);
});

test("a saved scene is not changed by editing the shots, and saving again replaces it", () => {
  const { setShots, shotsOf: of, saveScene, loadScene, changeShot, kept } = shotsOf();
  setShots(1, [{ at: { x: 1 }, text: "a" }]);
  const scene = saveScene("  ", 1);
  assert.equal(scene.name, "Scene 1");
  changeShot(1, 0, { text: "b" });
  loadScene(scene, 2);
  assert.equal(of(2)[0].text, "a");
  saveScene("Scene 1", 1);
  assert.equal(kept.scenes.length, 1);
  assert.equal(kept.scenes[0].shots[0].text, "b");
});
