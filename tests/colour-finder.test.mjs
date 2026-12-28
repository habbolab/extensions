import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./fake.mjs";

const { parts } = load("colour-finder/looks.js").ext;
const { lookOf, coloursIn, colourScore, labOf, rgbOf, hexOf, nearest } = parts;

// A drawing of `width` by `height` with a filled rectangle in it.
const drawing = (rectangles, width = 40, height = 40) => {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (const [x, y, w, h, colour] of rectangles)
    for (let row = y; row < y + h; row++) for (let column = x; column < x + w; column++) rgba.set([...rgbOf(colour), 255], (row * width + column) * 4);
  return lookOf(rgba, width, height);
};
const score = (look, colour) => colourScore(look, labOf(...rgbOf(colour)));

test("an icon with nothing drawn has no look", () => assert.equal(lookOf(new Uint8ClampedArray(400), 10, 10), null));

test("the main colour is the one drawn most, and black outlines do not count", () => {
  const look = drawing([[0, 0, 20, 20, "#000000"], [1, 1, 18, 14, "#d02020"], [1, 15, 18, 4, "#2040c0"]]);
  assert.equal(hexOf(Array.from(coloursIn(look)[0].rgb)), "#d02020");
  assert.ok(score(look, "#d62b2b") > 0.6);
  assert.ok(score(look, "#2450b8") < 0.3);
  assert.ok(score(look, "#151515") < 0.1);
});

test("black furni is black", () => assert.ok(score(drawing([[0, 0, 20, 20, "#101010"]]), "#151515") > 0.9));

test("shades of a colour count, other colours and greys do not", () => {
  const dark = drawing([[0, 0, 20, 20, "#a01818"]]);
  assert.ok(score(dark, "#d62b2b") > 0.3);
  assert.equal(score(dark, "#2e8b3d"), 0);
  assert.equal(score(dark, "#808080"), 0);
  assert.ok(score(drawing([[0, 0, 20, 20, "#f4f4f4"]]), "#ffffff") > 0.9);
  assert.equal(score(drawing([[0, 0, 20, 20, "#808080"]]), "#ffffff"), 0);
});

test("the nearest look is the one with the same shape and colour", () => {
  const looks = new Map([
    ["same", drawing([[2, 2, 10, 30, "#d02020"]])],
    ["shape", drawing([[5, 5, 10, 30, "#2040c0"]])],
    ["colour", drawing([[0, 10, 36, 8, "#d02020"]])],
    ["none", null],
  ]);
  const subject = drawing([[0, 0, 10, 30, "#d02020"]]);
  const names = (match) => Array.from(nearest(subject, looks.keys(), looks, match), ([key]) => key);
  assert.equal(names("both")[0], "same");
  assert.deepEqual(names("shape").slice(0, 2).sort(), ["same", "shape"]);
  assert.deepEqual(names("colour").slice(0, 2).sort(), ["colour", "same"]);
  assert.ok(!names("both").includes("none"));
});

test("a colour is read from text", () => {
  assert.deepEqual(Array.from(rgbOf(" #8B5A2B ")), [139, 90, 43]);
  assert.equal(rgbOf("brown"), null);
});

test("both extensions look at furni the same way", () => {
  for (const name of ["looks.js", "icons.js"]) assert.equal(readFileSync(new URL(`../extensions/look-alike/${name}`, import.meta.url), "utf8"), readFileSync(new URL(`../extensions/colour-finder/${name}`, import.meta.url), "utf8"));
});
