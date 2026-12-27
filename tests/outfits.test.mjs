import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const map = (items) => ({ getValues: () => items });
const start = ({ club = 0, owned = [], figure = "hd-1-1.ch-10-1.lg-20-1" } = {}) => {
  const loaded = load(["saved", "figure"].map((name) => `outfits/${name}.js`), {
    game: { me: { figure, gender: "M" }, engine: { sessionDataManager: { clubLevel: club }, catalog: { inventory: { _figureSetIds: owned, hasFigureSetIdInInventory: (id) => owned.includes(id) } } } },
  });
  const colours = new Map([[1, 0], [2, 0], [9, 1]].map(([id, clubLevel]) => [id, { id, clubLevel, isSelectable: true }]));
  const set = (type, id, more = {}) => ({ type, id, gender: "U", clubLevel: 0, isSelectable: true, isSellable: false, parts: [{ colorLayerIndex: 1 }], ...more });
  const sets = {
    hd: [set("hd", 1), set("hd", 2, { gender: "F" })],
    ch: [set("ch", 10), set("ch", 11, { clubLevel: 1 }), set("ch", 12, { parts: [{ colorLayerIndex: 2 }] })],
    lg: [set("lg", 20)],
    ha: [set("ha", 30, { isSellable: true }), set("ha", 31, { isSellable: true })],
  };
  const typeOf = (type) => sets[type] && { paletteID: 1, partSets: map(sets[type]), getPartSet: (id) => sets[type].find((each) => each.id === id) ?? null, isMandatory: () => type !== "ha" };
  loaded.ext.ui.windowManager = { avatarRenderer: { getFigureData: () => ({ getSetType: typeOf, getPalette: () => ({ colors: colours }) }) } };
  return loaded.ext.parts;
};

test("a figure is read and written the same", () => {
  const { readFigure, writeFigure } = start();
  const text = "hr-515-33.lg-716-66-62.sh-735-68";
  assert.equal(writeFigure(readFigure(text)), text);
  assert.deepEqual(plain(readFigure("")), {});
});

test("what is not yours or for the club is told, and left out", () => {
  const parts = start({ owned: [31] });
  assert.equal(parts.problemOf("ha", [30, 1], "M"), "not yours");
  assert.equal(parts.problemOf("ha", [31, 1], "M"), "");
  assert.equal(parts.problemOf("ch", [11, 1], "M"), "club");
  assert.equal(parts.problemOf("ch", [10, 9], "M"), "club");
  assert.equal(parts.problemOf("hd", [2, 1], "M"), "not yours");
  assert.equal(parts.wearable("hd-1-2.ch-11-2.lg-20-9.ha-30-1", "M"), "hd-1-2.ch-10-1.lg-20-1");
  assert.equal(start({ club: 1 }).problemOf("ch", [11, 9], "M"), "");
});

test("what you wear already is yours", () => {
  assert.deepEqual(plain(start({ figure: "hd-1-1.ch-11-9.lg-20-1" }).missingFrom("hd-1-1.ch-11-9.lg-20-1", "M")), []);
});

test("a random look has only what you may wear, and keeps what is locked", () => {
  const { randomLook, missingFrom, readFigure } = start({ owned: [31] });
  for (let at = 0; at < 200; at++) {
    const look = randomLook("hd-1-1.ch-10-1.lg-20-1.ha-30-1", "M", { kept: ["ha"] });
    assert.deepEqual(plain(missingFrom(look, "M")), ["ha"]);
    assert.equal(String(readFigure(look).ha), "30,1");
    assert.ok(readFigure(look).hd && readFigure(look).ch && readFigure(look).lg);
    const coloured = readFigure(randomLook("hd-1-1.ch-12-1-1.lg-20-1", "M", { coloursOnly: true }));
    assert.equal(coloured.ch[0], 12);
    assert.equal(coloured.ch.length, 3);
    assert.ok(!coloured.ha);
  }
});

test("outfits go to text and come back once, also when the lines were joined", () => {
  const from = start();
  from.addOutfit("Work | day", "hd-1-1.ch-10-1", "M");
  from.addOutfit("Party", "hd-2-1.ch-12-1-2", "F");
  const text = from.writeOutfits();
  for (const each of [text, text.replace("\n", " ")]) {
    const to = start();
    assert.deepEqual(plain(to.readOutfits(each)), { found: 2, added: 2 });
    assert.deepEqual(plain(to.saved.outfits), [{ name: "Work   day", figure: "hd-1-1.ch-10-1", gender: "M" }, { name: "Party", figure: "hd-2-1.ch-12-1-2", gender: "F" }]);
  }
  assert.deepEqual(plain(from.readOutfits("hd-9-1.lg-20-1", "F")), { found: 1, added: 1 });
  assert.equal(from.saved.outfits.at(-1).name, "Outfit 3");
  assert.equal(from.readOutfits("hello").found, 0);
});

test("outfits are moved, renamed and removed", () => {
  const parts = start();
  const [a, b] = ["a", "b"].map((name) => parts.addOutfit(name, "hd-1-1", "M"));
  parts.moveOutfit(b, -1);
  parts.moveOutfit(b, -1);
  assert.deepEqual(plain(parts.saved.outfits.map(({ name }) => name)), ["b", "a"]);
  parts.renameOutfit(a, "c");
  parts.removeOutfit(b);
  assert.deepEqual(plain(parts.saved.outfits.map(({ name }) => name)), ["c"]);
});
