import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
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

test("there is no recording where a video can not be saved", () => {
  const buttons = (SAVES) => {
    const { ext, context } = load([], { game: { room: { id: 7, users: [] } } });
    let pages;
    const View = function (options) {
      pages = options.pages;
    };
    const kept = { scenes: [] };
    const parts = { View, SAVES, kept, xml: { INK: {} }, INK: {}, show: {}, shotsOf: () => [{ glide: 1, hold: 1 }], seconds: () => 2, roomId: () => 7, onVisit: () => {}, GLIDES: [], HOLDS: [], ZOOMS: [] };
    ext.parts = parts;
    vm.runInContext(readFileSync(new URL("../extensions/director/view.js", import.meta.url), "utf8"), context);
    let shown;
    const element = { enable: () => {}, disable: () => {} };
    pages.shots.draw({ find: () => element, show: () => {}, valueOf: () => "", tables: { list: { show: () => {} } }, card: (name, card) => (shown = card) });
    return shown.buttons.filter(Boolean).map(([caption]) => caption).join();
  };
  assert.equal(buttons(true), "Play,Record");
  assert.equal(buttons(false), "Play");
});
