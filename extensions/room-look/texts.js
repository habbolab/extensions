const ext = oc.extension();

const MOST = 300;
const mine = ext.state({ texts: {} }, { persist: "texts" });
mine.texts = Object.fromEntries(Object.entries(mine.texts ?? {}).filter(([, text]) => typeof text == "string"));

const real = new Map();
let manager = null;
const book = () => (manager ??= ext.ui.windowManager?.localization ?? null);
const entryOf = (key) => book()?.getLocalizationRaw(key) ?? null;

ext.own(() => real.forEach((text, key) => entryOf(key)?.setValue(text)));

// The client reads its texts after the extensions started, and again when the hotel gets another language.
ext.wrap("CoreLocalizationManager", "updateLocalization", function (next, key, text) {
  manager = this;
  if (!Object.hasOwn(mine.texts, key)) return next(key, text);
  real.set(key, text);
  return next(key, mine.texts[key]);
});

function show(key, text) {
  const entry = entryOf(key);
  if (!entry) return;
  if (!real.has(key)) real.set(key, entry.raw);
  entry.setValue(text);
}
function setText(key, text) {
  mine.texts = { ...mine.texts, [key]: text };
  show(key, text);
}
function resetText(key) {
  const { [key]: gone, ...texts } = mine.texts;
  mine.texts = texts;
  if (real.has(key)) entryOf(key)?.setValue(real.get(key));
  real.delete(key);
}
const resetTexts = () => Object.keys(mine.texts).forEach(resetText);
const realText = (key) => real.get(key) ?? entryOf(key)?.raw ?? "";
const textOf = (key) => mine.texts[key] ?? realText(key);

for (const [key, text] of Object.entries(mine.texts)) show(key, text);

// A field has one line, so a new line is written as \n, as the hotel does.
const toLine = (text) => String(text).replace(/\n/g, "\\n");
const fromLine = (line) => line.replace(/\\n/g, "\n");

let last = { asked: null };
function findTexts(query, changedOnly) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const keys = changedOnly ? Object.keys(mine.texts).sort() : null;
  const asked = JSON.stringify([words, keys ?? mine.texts]);
  if (asked === last.asked) return last;
  const found = [];
  let count = 0;
  for (const key of keys ?? (words.length ? (book()?.getKeys() ?? []) : [])) {
    const text = textOf(key);
    const place = `${key} ${text}`.toLowerCase();
    if (!words.every((word) => place.includes(word))) continue;
    if (++count <= MOST) found.push({ key, text });
  }
  last = { asked, found, count };
  return last;
}

ext.parts = { ...ext.parts, mine, setText, resetText, resetTexts, realText, textOf, toLine, fromLine, findTexts };
