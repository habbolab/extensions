import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const lab = load([]);
  lab.ext.parts = { chatBubbles: () => ({ redraw() {} }) };
  lab.run("bubble-studio/studio.js");
  return lab.ext.parts;
};

test("keywords are marked as whole words, outside tags and entities", () => {
  const { marked } = start();
  const mark = (word) => `<font color="red"><b>${word}</b></font>`;
  assert.equal(marked("Game on, gamers: game!", "game", "red"), `${mark("Game")} on, gamers: ${mark("game")}!`);
  assert.equal(marked('<font color="#fff">font</font> &lt;b&gt;', "font, lt, fff", "red"), `<font color="#fff">${mark("font")}</font> &lt;b&gt;`);
  assert.equal(marked("is a.b (c)", "a.b, (", "red"), `is ${mark("a.b")} (c)`);
  assert.equal(marked("nothing", " , ", "red"), "nothing");
});

test("a person's own look wins over that of all, and an empty one is not kept", () => {
  const { options, setPerson, lookOf } = start();
  options.fill = "white";
  setPerson("Noor", "fill", "black");
  assert.equal(lookOf("hi", "Noor").fill, 0x222222);
  assert.equal(lookOf("hi", "Muts").fill, 0xffffff);
  setPerson("Noor", "fill", "");
  assert.equal(Object.keys(options.people).length, 0);
  assert.equal(lookOf("hi", "constructor").fill, 0xffffff);
});

test("the whole bubble is marked only for a keyword", () => {
  const { options, lookOf } = start();
  Object.assign(options, { keywords: "game", whole: true });
  assert.equal(lookOf("a game", "Noor").fill, 0xfff1a8);
  assert.equal(lookOf("a gamer", "Noor").fill, undefined);
});
