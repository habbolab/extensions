import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const setup = (storage) => load(["sound-mixer/core.js", "sound-mixer/mix.js"], { storage });
const sample = () => {
  const played = [];
  return { volume: 1, played, stop: () => played.push("stop") };
};

test("each sound of the client has its kind", () => {
  const { kindOfSound } = setup().ext.parts;
  assert.deepEqual(
    ["HBST_message_sent", "HBST_pixels", "HBST_respect", "CAMERA_shutter", "HBSTG_snowwar_hit1", "HBST_call_for_help", "FURNITURE_cuckoo_clock", "other"].map(kindOfSound).join(),
    "messages,money,respect,camera,games,help,clock,",
  );
});

test("volumes multiply, and muting and muting all silence", () => {
  const { levelOf, setVolume, toggle, muteAll, reset } = setup().ext.parts;
  setVolume("kind furni", 40);
  setVolume("furni block", 60);
  assert.equal(levelOf("kind furni", "furni block"), 0.24);
  toggle("furni block");
  assert.equal(levelOf("kind furni", "furni block"), 0);
  setVolume("furni block", 180);
  assert.equal(levelOf("kind furni", "furni block"), 0.4);
  muteAll();
  assert.equal(levelOf("kind money"), 0);
  reset();
  assert.equal(levelOf("kind furni", "furni block"), 1);
});

test("a sound starts softer and the client keeps its own volume", () => {
  const { ext, wraps } = setup({ volumes: { "kind money": 20 }, muted: { "kind respect": true } });
  const manager = { _genericVolume: 0.5 };
  const started = [];
  const play = wraps.get("HabboSoundManagerFlash10.playSound");
  const next = (id) => started.push([id, manager._genericVolume]);
  play.call(manager, next, "HBST_purchase");
  play.call(manager, next, "HBST_respect");
  assert.equal(JSON.stringify(started), '[["HBST_purchase",0.1]]');
  assert.equal(manager._genericVolume, 0.5);
  assert.equal(ext.parts.stateOf("kind respect"), "Muted");
});

test("a muted sound furni stops instead of playing", () => {
  const { ext, wraps } = setup();
  const sound = sample();
  const manager = { _volume: 0.8, _loadedSamples: { getValue: () => sound } };
  const play = wraps.get("FurniSamplePlaybackManager.playSample");
  let played = 0;
  play.call(manager, () => played++, 7);
  assert.equal(sound.volume, 0.8);
  ext.parts.toggle("kind furni");
  play.call(manager, () => played++, 7);
  assert.equal(played, 1);
  assert.deepEqual(sound.played, ["stop"]);
});
