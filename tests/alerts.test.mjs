import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInContext } from "node:vm";
import { load } from "./fake.mjs";

const NOOR = { id: 2, name: "Noor", kind: "user" };
const run = (context, file) => runInContext(`(function () {\n${readFileSync(new URL(`../extensions/alerts/${file}`, import.meta.url), "utf8")}\n})();`, context);
function start() {
  const rung = [];
  const notes = [];
  const handlers = {};
  const all = load([], { game: { me: { id: 1, name: "Muts" }, room: { id: 1, users: [NOOR] }, on: (type, fn) => (handlers[type] = fn) } });
  all.ext.parts = { ring: (event) => rung.push(event) };
  all.context.document.hidden = true;
  all.context.Notification = class {
    static permission = "granted";
    constructor(title, { body }) {
      notes.push([title, body]);
    }
  };
  run(all.context, "events.js");
  const say = (text, type = "chat", user = NOOR) => handlers.message({ type, user, text });
  return { ...all, rung, notes, say, parts: all.ext.parts };
}

test("a name or a word counts only on its own", () => {
  const { parts } = start();
  assert.equal(parts.says("hi MUTS!", ["Muts"]), true);
  assert.equal(parts.says("mutsje", ["Muts"]), false);
  assert.equal(parts.says("I am -=x=- here", ["-=x=-"]), true);
  assert.equal(parts.says("anything", ["", undefined]), false);
});

test("alerts rings once for a line, and leaves whispers to the friend list by default", () => {
  const { say, rung, notes, parts } = start();
  say("hi muts", "whisper");
  say("psst", "whisper");
  say("just talk");
  say("muts is me", "chat", { id: 1, name: "Muts", kind: "user" });
  say("Welcome muts", "chat", { id: 9, name: "Kelner", kind: "bot" });
  assert.deepEqual(rung, ["name", "whisper"]);
  assert.deepEqual(notes, [["Noor", "hi muts"]]);
  parts.settings.words = ["plants"];
  say("who sells plants", "shout");
  assert.equal(notes.length, 2);
});

test("only a trade somebody else starts is a request, and only new messages count", () => {
  const { fire, rung, notes } = start();
  const trade = () => fire("in", "TradingOpen", { values: { userID: 1, otherUserID: 2 } });
  trade();
  assert.deepEqual(notes, [], "no note unless asked for");
  fire("out", "OpenTrading");
  trade();
  fire("in", "NewConsole", { values: { chatId: 2, senderId: 2, senderName: "Noor", messageText: "old", secondsSinceSent: 500 } });
  fire("in", "Doorbell", { values: { userName: "" } });
  assert.deepEqual(rung, ["trade"]);
});

test("a file of your own that is too big is not kept", async () => {
  const all = load("alerts/sounds.js");
  assert.match(await all.ext.parts.keepFile("name", { size: 300 * 1024, name: "long.wav" }), /over 200 KB/);
  assert.equal(all.ext.parts.fileOf("name"), null);
});
