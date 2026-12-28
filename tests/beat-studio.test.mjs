import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => load(["beat-studio/samples.js", "beat-studio/pattern.js", "beat-studio/input.js"]).ext.parts;

test("every sound set has nine sounds of its own", () => {
  const { PACKS, sampleId, placeOf } = start();
  const ids = PACKS.flatMap((pack) => Array.from({ length: 9 }, (_, at) => sampleId(pack, at + 1)));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([sampleId(1, 1), sampleId(72, 9), sampleId(80, 1), sampleId(81, 9)], [1, 648, 737, 754]);
  for (const id of [1, 10, 648, 737, 754]) assert.equal(sampleId(...placeOf(id)), id);
});

test("a hit ends by the length of its track", () => {
  const { newPattern, cutOf, hitsAt, stepSeconds } = start();
  const pattern = newPattern();
  const track = pattern.tracks[0];
  track.hits = [0, 4, 20];
  assert.equal(stepSeconds(pattern), 0.125);
  assert.equal(cutOf(pattern, track, 0), null);
  track.length = 2;
  assert.equal(cutOf(pattern, track, 0), 0.25);
  track.length = -1;
  assert.equal(cutOf(pattern, track, 0), 0.5);
  assert.equal(cutOf(pattern, track, 4), 1.5);
  track.hits = [3];
  assert.equal(cutOf(pattern, track, 3), 2);
  assert.equal(hitsAt(pattern, 3).length, 1);
  track.muted = true;
  assert.equal(hitsAt(pattern, 3).length, 0);
});

test("a WAV file says what is in it, and loud sounds are turned down", () => {
  const { wav } = start();
  const bytes = wav([Float32Array.of(2, -1), Float32Array.of(0, 0.5)], 44100);
  const view = new DataView(bytes.buffer);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4), ...bytes.slice(8, 16)), "RIFFWAVEfmt ");
  assert.equal(view.getUint32(4, true), bytes.length - 8);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint32(40, true), 8);
  assert.deepEqual([44, 46, 48, 50].map((at) => view.getInt16(at, true)), [32767, 0, -16383, 8192]);
});

test("MIDI notes go over the nine pads from C1", () => {
  const { padOfNote } = start();
  assert.deepEqual([36, 44, 45, 35, 0].map(padOfNote), [1, 9, 1, 9, 1]);
});
