import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const setup = () => {
  const loaded = load("mail-desk/mail.js", { game: { engine: { sessionDataManager: { userId: 1, userName: "Muts" } } } });
  const hear = (direction, name, message) => loaded.intercepts.filter((each) => each.direction === direction && each.names.includes(name)).forEach((each) => each.fn(message));
  const history = (chatId, rows) => hear("in", "ConsoleMessageHistory", { values: { chatId, historyFragment: rows.map(([senderId, message, secondsSinceSent, messageId]) => ({ senderId, senderName: "", message, secondsSinceSent, messageId })) } });
  return { ...loaded, hear, history };
};

test("search finds all the words, newest first, and only one friend when asked", () => {
  const { ext, history } = setup();
  history(2, [[2, "Bring the pinball machine", 100, "a"], [1, "Which machine?", 50, "b"]]);
  history(3, [[3, "A machine for coffee", 10, "c"]]);
  assert.equal(ext.parts.search("machine").map(({ id }) => id).join(), "c,b,a");
  assert.equal(ext.parts.search("machine pinball").map(({ id }) => id).join(), "a");
  assert.equal(ext.parts.search("machine", 2).map(({ mine }) => mine).join(), "true,false");
});

test("what you sent is there once when the hotel gives it back", () => {
  const { ext, hear, history } = setup();
  hear("out", "SendMsg", { args: [2, "See you", 4] });
  hear("in", "NewConsole", { values: { chatId: 2, confirmationId: 4, senderId: 1, messageText: "See you" } });
  assert.equal(ext.parts.search("").length, 1);
  history(2, [[1, "See you", 3, "d"]]);
  assert.equal(ext.parts.search("").map(({ id }) => id).join(), "d");
});

test("a template gets the name, stays short and is kept once", () => {
  const { fill, addTemplate, templates } = setup().ext.parts;
  assert.equal(fill("Hi {name}, bye {name}", "Noor"), "Hi Noor, bye Noor");
  assert.equal(fill("x".repeat(200), "Noor").length, 128);
  assert.equal(addTemplate("  Hi   there "), true);
  assert.equal(addTemplate("Hi there"), false);
  assert.equal(templates.length, 1);
});
