const ext = oc.extension();

// The colours the client itself knows, in the shade it shows them in.
const COLOURS = [["red", "Red", "8b1919"], ["orange", "Orange", "9c3a00"], ["yellow", "Yellow", "6f5b00"], ["green", "Green", "008000"], ["cyan", "Cyan", "007f7f"], ["blue", "Blue", "004c99"], ["purple", "Purple", "4c008c"], ["pink", "Pink", "9c145b"]];
// Characters the font of the client draws as a picture.
const SIGNS = [["ƒ", "Heart"], ["|", "Open heart"], ["¥", "Star"], ["\u2014", "Music"], ["•", "Thumb up"], ["÷", "Thumb down"], ["º", "Lightning"], ["¶", "Light"], ["µ", "Coffee"], ["±", "Phone"], ["†", "Bomb"], ["ª", "Skull"], ["‡", "Forbidden"], ["»", "Clubs"], ["¬", "Fish"]];
const LONGEST = 100;

const NAMES = COLOURS.map(([name]) => name);
const PREFIX = new RegExp(`^@(${NAMES.join("|")})@ ?`);
const TAG = new RegExp(`\\[/?(?:b|i|u|${NAMES.join("|")})\\]`, "gi");
const COLOUR_BEFORE = new RegExp(`\\[(${NAMES.join("|")})\\]$`, "i");

// Every edit takes a text with what is selected in it, and gives the same back.
const put = ({ text, from, to }, sign) => ({ text: text.slice(0, from) + sign + text.slice(to), from: from + sign.length, to: from + sign.length });

const unwrap = ({ text, from, to }, open, close) => ({
  text: text.slice(0, from - open.length) + text.slice(from, to) + text.slice(to + close.length), from: from - open.length, to: to - open.length,
});
const wrap = (edit, tag) => {
  const { text, from, to } = edit;
  const [open, close] = [`[${tag}]`, `[/${tag}]`];
  if (text.slice(0, from).endsWith(open) && text.startsWith(close, to)) return unwrap(edit, open, close);
  return { text: text.slice(0, from) + open + text.slice(from, to) + close + text.slice(to), from: from + open.length, to: to + open.length };
};
// Another colour takes the place of the one that is there.
const colour = (edit, name) => {
  const before = COLOUR_BEFORE.exec(edit.text.slice(0, edit.from))?.[1];
  const inside = before && before !== name && edit.text.startsWith(`[/${before}]`, edit.to) ? unwrap(edit, `[${before}]`, `[/${before}]`) : edit;
  return wrap(inside, name);
};
// Takes the tags out of what is selected, or out of everything.
const clear = ({ text, from, to }) => {
  if (from === to) {
    const left = text.slice(0, from).replace(TAG, "");
    return { text: left + text.slice(from).replace(TAG, ""), from: left.length, to: left.length };
  }
  const inside = text.slice(from, to).replace(TAG, "");
  return { text: text.slice(0, from) + inside + text.slice(to), from, to: from + inside.length };
};

// Chat knows one colour, for all of the line, and only at the start of what is said. `lead` is a part like ":tell Noor ".
const colourOf = (text) => PREFIX.exec(text)?.[1] ?? "";
const paint = ({ text, from, to }, name, lead = "") => {
  const said = text.slice(lead.length);
  const old = PREFIX.exec(said)?.[0].length ?? 0;
  const start = name && name !== colourOf(said) ? `@${name}@ ` : "";
  const moved = (at) => (at < lead.length ? at : lead.length + start.length + Math.max(0, at - lead.length - old));
  return { text: lead + start + said.slice(old), from: moved(from), to: moved(to) };
};
// The part before what is said: a way of speaking, and for a whisper to whom.
const leadOf = (text, { whisper, others }) => {
  const [first, name] = text.split(" ", 2);
  if (first === whisper) return name && text.startsWith(`${first} ${name} `) ? `${first} ${name} ` : text;
  return others.includes(first) && text.startsWith(`${first} `) ? `${first} ` : "";
};
const isCommand = (text) => /^[:;]\S/.test(text);
const inColour = (text, name) => {
  if (!name || !text.trim() || isCommand(text) || colourOf(text)) return text;
  const coloured = `@${name}@ ${text}`;
  return coloured.length > LONGEST ? text : coloured;
};

ext.parts = { ...ext.parts, COLOURS, SIGNS, LONGEST, put, wrap, colour, clear, paint, leadOf, colourOf, isCommand, inColour };
