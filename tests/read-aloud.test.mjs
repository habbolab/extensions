import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInContext } from "node:vm";
import { load } from "./fake.mjs";

const voice = (name, lang, localService = true) => ({ name, lang, localService, voiceURI: name });
const VOICES = [voice("Daniel", "en-GB"), voice("Karen", "en-AU"), voice("Zarvox", "en-US"), voice("Xander", "nl-NL"), voice("Cloud", "en-US", false)];
const run = (context, file) => runInContext(`(function () {\n${readFileSync(new URL(`../extensions/read-aloud/${file}`, import.meta.url), "utf8")}\n})();`, context);
const NOOR = { id: 2, name: "Noor", kind: "user", index: 1 };

function start() {
  const said = [];
  const handlers = {};
  let now = null;
  const all = load([], { game: { me: { id: 1, name: "Muts" }, on: (type, fn) => (handlers[type] = fn) } });
  Object.assign(all.context, {
    navigator: { language: "en-US" },
    speechSynthesis: { getVoices: () => VOICES, speak: (utterance) => (said.push(utterance.text), (now = utterance)), cancel: () => now?.onerror() },
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
      }
    },
  });
  for (const file of ["speech.js", "chat.js"]) run(all.context, file);
  const say = (text, type = "chat", user = NOOR) => handlers.message({ type, user, text });
  return { ...all, said, say, handlers, parts: all.ext.parts, end: () => now.onend() };
}

test("somebody keeps their voice, never a joke voice or one that sends the text away", () => {
  const { parts } = start();
  for (const name of ["Noor", "Pompon", "Vlechtje", "Muts", "a", "b"]) {
    const first = parts.voiceFor(name, {}, "en");
    assert.ok(["Daniel", "Karen"].includes(first.voice.name));
    assert.deepEqual(parts.voiceFor(name, {}, "en"), first);
  }
  assert.equal(parts.voiceFor("Noor", { voice: "Zarvox", pitch: 1.3 }, "en").voice.name, "Zarvox");
  assert.equal(parts.voiceFor("Noor", { voice: "Cloud" }, "en").voice.localService, true);
});

test("links and long runs are shortened", () => {
  const { parts } = start();
  assert.equal(parts.tidy("  looooooool   see https://example.com/x "), "loool see a link");
  assert.equal(parts.tidy("a b ".repeat(200)).length, 200);
});

test("a busy room drops the oldest lines, and stop says no more", () => {
  const { say, said, parts, end } = start();
  parts.turn(true);
  parts.settings.limit = 2;
  for (const text of ["one", "two", "three", "four"]) say(text);
  assert.deepEqual({ ...parts.queue.state() }, { speaking: "Noor: one", waiting: 2, skipped: 1 });
  end();
  assert.deepEqual(said, ["Noor: one", "Noor: three"]);
  parts.queue.stop();
  assert.deepEqual({ ...parts.queue.state() }, { speaking: "", waiting: 0, skipped: 0 });
});

test("only what you chose is read", () => {
  const { say, said, parts, end, fire } = start();
  say("off");
  parts.turn(true);
  say("mine", "chat", { id: 1, name: "Muts", kind: "user" });
  say("beep", "chat", { id: 9, name: "Kelner", kind: "bot" });
  parts.settings.whisper = false;
  say("psst", "whisper");
  parts.settings.only = true;
  say("not picked");
  parts.settings.people = { Noor: { read: true } };
  say("picked");
  end();
  const message = (secondsSinceSent) => fire("in", "NewConsole", { values: { chatId: 2, senderId: 2, senderName: "Noor", messageText: `sent ${secondsSinceSent}`, secondsSinceSent } });
  message(3600);
  message(1);
  assert.deepEqual(said, ["Noor: picked", "Noor: sent 1"]);
});

test("people who were already there are not announced", () => {
  const { said, parts, handlers, end } = start();
  Object.assign(parts.settings, { on: true, events: true });
  handlers.roomEnter();
  handlers.userJoin({ user: NOOR });
  handlers.userLeave({ user: null, index: 1 });
  assert.deepEqual(said, ["Noor left"]);
  end();
});
