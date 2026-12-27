const ext = oc.extension();
const { LONGEST, isCommand, inColour } = ext.parts;

const options = ext.state({ phrases: [], onPhrase: "fill", enter: "say", shift: "shout", to: "", colour: "", bar: true, wired: true }, { persist: "options" });

// Phrases: a dot and a short word stand for a text of your own.
const wordOf = (word) => String(word).trim().replace(/^\.+/, "").toLowerCase();
const phraseFor = (typed) => {
  const word = /^\.(\S+)$/.exec(typed.trim())?.[1].toLowerCase();
  return word ? options.phrases.find((phrase) => phrase.word === word) : undefined;
};
const savePhrase = (id, word, text) => {
  const phrase = { id: id ?? Math.max(0, ...options.phrases.map((each) => each.id)) + 1, word: wordOf(word), text: String(text).trim().slice(0, LONGEST) };
  if (!phrase.word || /\s/.test(phrase.word)) throw new Error("Give it a word without spaces");
  if (!phrase.text) throw new Error("Give it a text");
  if (options.phrases.some((each) => each.word === phrase.word && each.id !== phrase.id)) throw new Error(`.${phrase.word} is there already`);
  options.phrases = id === undefined ? [...options.phrases, phrase] : options.phrases.map((each) => (each.id === id ? phrase : each));
  return phrase;
};
const removePhrase = (id) => (options.phrases = options.phrases.filter((phrase) => phrase.id !== id));
const movePhrase = (id, by) => {
  const list = [...options.phrases];
  const at = list.findIndex((phrase) => phrase.id === id);
  if (at < 0 || !list[at + by]) return;
  [list[at], list[at + by]] = [list[at + by], list[at]];
  options.phrases = list;
};

const chatField = () => {
  const field = ext.ui.desktop()?.findChildByName("chat_input");
  return field && !field.disposed && field.name === "chat_input" ? field : null;
};
const change = (field, { text, from, to }) => {
  field.text = text;
  field.setSelection(from, to);
  field.requestChangeEvent();
};
const fillIn = (text) => {
  const field = ext.game.room && chatField();
  if (!field) return ext.ui.toast("You are not in a room");
  field.focus();
  change(field, { text, from: text.length, to: text.length });
};

const present = (name) => ext.game.room?.users.find((user) => user.kind === "user" && user.name.toLowerCase() === name.trim().toLowerCase());
// How a line goes out, only while the client sends what was typed.
let going = null;

ext.wrap("RoomChatInputView", "sendChatFromInputField", function (next, shift = false) {
  const field = this._inputField;
  if (!field || this._showingPlaceholderText || this._isGameSession || !field.text) return next(shift);
  const phrase = phraseFor(field.text);
  if (phrase) {
    change(field, { text: phrase.text, from: phrase.text.length, to: phrase.text.length });
    if (options.onPhrase === "fill") return;
  }
  const how = isCommand(field.text) ? "" : shift ? options.shift : options.enter;
  const to = how === "whisper" ? present(options.to) : null;
  if (how === "whisper" && !to) return ext.ui.toast(options.to.trim() ? `${options.to.trim()} is not here` : "Nobody to whisper to");
  going = { how, to: to?.name ?? "" };
  try {
    return next(shift);
  } finally {
    going = null;
  }
});
ext.wrap("RoomChatInputWidget", "sendChat", (next, text, type, to = "", style = 0) => {
  const Kind = oc.class("RoomWidgetChatMessage");
  const types = { say: Kind.CHAT_TYPE_SPEAK, shout: Kind.CHAT_TYPE_SHOUT, whisper: Kind.CHAT_TYPE_WHISPER };
  return going?.how ? next(text, types[going.how], going.to, style) : next(text, type, to, style);
});
const painted = (text) => (going ? inColour(text, options.colour) : text);
ext.wrap("RoomSession", "sendChatMessage", (next, text, ...rest) => next(painted(text), ...rest));
ext.wrap("RoomSession", "sendShoutMessage", (next, text, ...rest) => next(painted(text), ...rest));
ext.wrap("RoomSession", "sendWhisperMessage", (next, to, text, ...rest) => next(to, painted(text), ...rest));

ext.parts = { ...ext.parts, options, wordOf, phraseFor, savePhrase, removePhrase, movePhrase, chatField, change, fillIn };
