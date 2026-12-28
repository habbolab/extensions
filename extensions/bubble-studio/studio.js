const ext = oc.extension();
const { chatBubbles } = ext.parts;

// [key, caption, bubble, letters]
const FILLS = [
  ["", "As usual"],
  ["white", "White", 0xffffff, 0x222222],
  ["black", "Black", 0x222222, 0xffffff],
  ["yellow", "Yellow", 0xfff1a8, 0x222222],
  ["blue", "Blue", 0xcfe3ff, 0x16294f],
  ["green", "Green", 0xd3f2c4, 0x1c3a12],
  ["pink", "Pink", 0xffd6e8, 0x4f0f2b],
  ["purple", "Purple", 0xe4d6ff, 0x29174f],
];
// [key, caption, colour]
const INKS = [
  ["", "As usual"],
  ["red", "Red", 0xc0392b],
  ["orange", "Orange", 0xc26a0e],
  ["green", "Green", 0x2e8b3c],
  ["blue", "Blue", 0x2f6fb0],
  ["purple", "Purple", 0x7a4fb0],
  ["pink", "Pink", 0xc2447a],
  ["grey", "Grey", 0x777777],
];
const MARKED = [0xfff1a8, 0x222222];

const usualOptions = () => ({ size: 1, fill: "", name: "", names: true, time: false, keywords: "", mark: "red", whole: false, people: {} });
const options = ext.state(usualOptions(), { persist: "options" });

const personOf = (name) => (Object.hasOwn(options.people, name) ? options.people[name] : {});
function setPerson(name, key, value) {
  const { [name]: _, ...rest } = options.people;
  const own = Object.fromEntries(Object.entries({ ...personOf(name), [key]: value }).filter(([, each]) => each));
  options.people = Object.keys(own).length ? { ...rest, [name]: own } : rest;
}

const wordsOf = (keywords) => keywords.split(",").map((word) => word.trim()).filter(Boolean);
// Finds whole words, and leaves alone what is inside a tag or an entity.
function marked(text, keywords, colour) {
  const words = wordsOf(keywords).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return text;
  const find = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return String(text)
    .split(/(<[^>]*>|&#?\w+;)/)
    .map((part, at) => (at % 2 ? part : part.replace(find, (word) => `<font color="${colour}"><b>${word}</b></font>`)))
    .join("");
}
const hex = (colour) => `#${colour.toString(16).padStart(6, "0")}`;
const colourOf = (key) => INKS.find(([each]) => each === key)?.[2];

// What a line by this name looks like: its bubble and letters, and the colour of its name.
function lookOf(text, name) {
  const own = personOf(name);
  const hit = marked(text, options.keywords, "") !== String(text);
  const chosen = FILLS.find(([key]) => key === (own.fill || options.fill));
  const [fill, ink] = hit && options.whole ? MARKED : (chosen?.slice(2) ?? []);
  return { fill, ink, edge: hit && options.whole ? colourOf(options.mark) : 0x222222, name: colourOf(own.name || options.name) };
}
const clock = (date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

const bubbles = chatBubbles({
  rank: 1,
  scale: () => options.size,
  words(item, args, draw, style) {
    const [name, ...rest] = args;
    const { text, _hideUsername: hidden } = item;
    const look = lookOf(text, name);
    const letters = style.textFormat.color;
    const time = options.time ? `<font color="#888888">${clock((item.ocTime ??= new Date()))}</font> ` : "";
    const named = options.names && !item.hideUsername;
    item.text = marked(text, options.keywords, hex(colourOf(options.mark) ?? 0xc0392b));
    if (!named) item.text = time + item.text;
    item._hideUsername = !named;
    if (look.ink !== undefined) style.textFormat.color = look.ink;
    try {
      draw([named ? time + (look.name === undefined || !name ? name : `<font color="${hex(look.name)}">${name}</font>`) : name, ...rest]);
    } finally {
      Object.assign(item, { text, _hideUsername: hidden });
      style.textFormat.color = letters;
    }
  },
  skin(item, name) {
    const { fill, edge } = lookOf(item.text, name);
    return fill === undefined ? null : { fill, edge };
  },
});

let waiting = null;
options.watch(() => {
  waiting?.();
  // Not for every letter typed of a keyword.
  waiting = ext.setTimeout(bubbles.redraw, 250);
});

ext.parts = { ...ext.parts, FILLS, INKS, options, usualOptions, personOf, setPerson, wordsOf, marked, lookOf };
