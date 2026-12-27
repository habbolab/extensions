import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const FILES = ["text", "send"].map((name) => `chat-tools/${name}.js`);
const start = (options = {}, users = []) => {
  const loaded = load(FILES, { game: { room: { id: 1, users } } });
  Object.assign(loaded.ext.parts.options, options);
  loaded.oc.class = () => ({ CHAT_TYPE_SPEAK: 0, CHAT_TYPE_WHISPER: 1, CHAT_TYPE_SHOUT: 2 });
  return { ...loaded, ...loaded.ext.parts };
};
const plain = (value) => JSON.parse(JSON.stringify(value));
// What the client does with a typed line, with the hooks of the extension around it.
const type = ({ wraps }, text, shift = false) => {
  const out = [];
  const field = { text, setSelection() {}, requestChangeEvent() {} };
  const session = (name) => (...args) => wraps.get(`RoomSession.${name}`)((...last) => out.push([name, ...last]), ...args);
  const send = (said, kind, to) => (kind === 1 ? session("sendWhisperMessage")(to, said, 0) : session(kind === 2 ? "sendShoutMessage" : "sendChatMessage")(said, 0));
  wraps.get("RoomChatInputView.sendChatFromInputField").call({ _inputField: field }, (loud) => {
    wraps.get("RoomChatInputWidget.sendChat")(send, field.text, loud ? 2 : 0, "", 0);
    field.text = "";
  }, shift);
  return { out, left: field.text };
};

test("tags go around what is selected, and off again", () => {
  const { wrap, colour, clear } = start();
  const bold = wrap({ text: "a word", from: 2, to: 6 }, "b");
  assert.deepEqual(plain(bold), { text: "a [b]word[/b]", from: 5, to: 9 });
  assert.deepEqual(plain(wrap(bold, "b")), { text: "a word", from: 2, to: 6 });
  const red = colour(bold, "red");
  assert.equal(red.text, "a [b][red]word[/red][/b]");
  assert.equal(colour(red, "blue").text, "a [b][blue]word[/blue][/b]");
  assert.deepEqual(plain(clear({ ...red, from: 0, to: 0 })), { text: "a word", from: 0, to: 0 });
  assert.equal(clear({ text: "[b]a[/b] [b]b[/b] [x]", from: 0, to: 8 }).text, "a [b]b[/b] [x]");
});

test("chat has one colour, after the way of speaking", () => {
  const { paint, leadOf } = start();
  const modes = { whisper: ":tell", others: [":shout"] };
  assert.equal(leadOf(":tell Noor hey you", modes), ":tell Noor ");
  assert.equal(leadOf(":shout hey", modes), ":shout ");
  assert.equal(leadOf("hey you", modes), "");
  assert.deepEqual(plain(paint({ text: ":tell Noor hey", from: 14, to: 14 }, "red", ":tell Noor ")), { text: ":tell Noor @red@ hey", from: 20, to: 20 });
  assert.equal(paint({ text: "@red@ hey", from: 0, to: 0 }, "blue").text, "@blue@ hey");
  assert.equal(paint({ text: "@red@ hey", from: 9, to: 9 }, "").text, "hey");
  assert.equal(paint({ text: "@red@ hey", from: 9, to: 9 }, "red").from, 3);
});

test("a standard colour leaves commands, long lines and other colours alone", () => {
  const { inColour } = start();
  assert.equal(inColour("hey", "red"), "@red@ hey");
  for (const text of [":sit", ";copy", "@blue@ hey", "x".repeat(98), " "]) assert.equal(inColour(text, "red"), text);
});

test("a phrase is filled in or said once", () => {
  const phrases = [{ id: 1, word: "hi", text: "Hello there" }];
  assert.deepEqual(type(start({ phrases }), ".hi"), { out: [], left: "Hello there" });
  assert.deepEqual(type(start({ phrases, onPhrase: "send" }), ".hi"), { out: [["sendChatMessage", "Hello there", 0]], left: "" });
  assert.deepEqual(type(start({ phrases, onPhrase: "send" }), "say .hi").out, [["sendChatMessage", "say .hi", 0]]);
  assert.deepEqual(type(start({ phrases }), "...").out, [["sendChatMessage", "...", 0]]);
});

test("enter and shift do what is chosen, commands stay as they are", () => {
  const loaded = start({ enter: "shout", shift: "say", colour: "red" });
  assert.deepEqual(type(loaded, "one").out, [["sendShoutMessage", "@red@ one", 0]]);
  assert.deepEqual(type(loaded, "two", true).out, [["sendChatMessage", "@red@ two", 0]]);
  assert.deepEqual(type(loaded, ":sit").out, [["sendChatMessage", ":sit", 0]]);
});

test("a whisper to somebody who is not there is never said out loud", () => {
  const noor = { name: "Noor", kind: "user" };
  assert.deepEqual(type(start({ enter: "whisper", to: " noor " }, [noor]), "psst").out, [["sendWhisperMessage", "Noor", "psst", 0]]);
  for (const options of [{ to: "Zeno" }, { to: "" }]) {
    const loaded = start({ enter: "whisper", ...options }, [noor]);
    assert.deepEqual(type(loaded, "psst"), { out: [], left: "psst" });
    assert.equal(loaded.toasts.length, 1);
  }
});

test("what others send through the client is not coloured", () => {
  const { wraps } = start({ colour: "red" });
  const out = [];
  wraps.get("RoomSession.sendChatMessage")((...args) => out.push(args), "from elsewhere", 0);
  assert.deepEqual(out, [["from elsewhere", 0]]);
});

test("phrases are added, changed, moved and removed", () => {
  const { options, savePhrase, movePhrase, removePhrase } = start();
  options.phrases = [];
  savePhrase(undefined, ".Hi", " Hello ");
  const second = savePhrase(undefined, "bye", "See you");
  assert.throws(() => savePhrase(undefined, "HI", "again"), /there already/);
  assert.throws(() => savePhrase(undefined, "two words", "x"), /without spaces/);
  assert.throws(() => savePhrase(undefined, "x", " "), /a text/);
  savePhrase(second.id, "cu", "See you");
  movePhrase(second.id, -1);
  movePhrase(second.id, -1);
  assert.deepEqual(plain(options.phrases), [{ id: 2, word: "cu", text: "See you" }, { id: 1, word: "hi", text: "Hello" }]);
  removePhrase(2);
  assert.equal(options.phrases.length, 1);
});
