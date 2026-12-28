import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const parts = () => load("disco/beat.js").ext.parts;

test("the lights never change more than three times a second, however fast the music is", () => {
  const { pulse } = parts();
  for (const perSecond of [1, 2, 3, 7, 30]) {
    const count = pulse();
    const changes = [];
    let last = 0;
    for (let now = 0; now <= 20_000; now += 10) {
      const step = count(Math.floor((now * perSecond) / 1000), now);
      if (step.count !== last) changes.push(now);
      last = step.count;
      assert.ok(step.fade >= 0 && step.fade <= 1);
    }
    for (let n = 3; n < changes.length; n++) assert.ok(changes[n] - changes[n - 3] > 1000, `${perSecond} beats a second`);
    assert.ok(changes.length >= 19);
  }
});

test("silence leaves the colour as it is", () => {
  const count = parts().pulse();
  count(1, 0);
  assert.equal(count(null, 5000).count, 1);
  assert.equal(count(1, 9000).count, 1);
});

test("a tapped tempo follows the taps and starts again after a pause", () => {
  const tempo = parts().tapper();
  for (const at of [0, 500, 1000, 1500]) tempo.tap(at);
  assert.equal(tempo.bpm, 120);
  assert.equal(tempo.beat(2499), 1);
  assert.equal(tempo.beat(2500), 2);
  tempo.tap(10_000);
  assert.equal(tempo.bpm, 120);
  tempo.tap(10_100);
  assert.equal(tempo.bpm, 240);
});

test("colours mix from one to the other", () => {
  const { mix } = parts();
  assert.equal(mix(0x000000, 0xff8040, 0), 0x000000);
  assert.equal(mix(0x000000, 0xff8040, 1), 0xff8040);
  assert.equal(mix(0x000000, 0xff8040, 0.5), 0x804020);
});
