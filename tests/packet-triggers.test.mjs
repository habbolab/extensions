import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const start = () => {
  const said = [];
  const loaded = load("packet-triggers/packet-triggers.js", { game: { me: { index: 0 }, room: { id: 1, users: [{ index: 0, name: "Muts" }, { index: 1, name: "Noor" }] }, say: (text) => said.push(text) } });
  const chat = (text, userId = 1, name = "Chat") => {
    const replaced = [];
    const message = loaded.fire("in", name, { values: { userId, text, styleId: 0, hidden: false }, parts: [["i", userId], ["s", text]], replace: (values) => replaced.push(values), toExpression: () => `{in:${name}}{i:${userId}}{s:"${text}"}` });
    return { ...message, replaced };
  };
  const add = (rule) => loaded.get("rules").push({ id: loaded.get("rules").length + 1, on: true, contains: "", delay: 0, count: 0, ...rule });
  return { ...loaded, said, chat, add };
};

test("triggers saved by an older version still send their packet", async () => {
  const { add, chat, sent } = start();
  add({ when: "in:chat", contains: "hello", then: '{out:Whisper}{s:"$2"}' });
  chat("nothing");
  chat("Hello you");
  await settle();
  assert.deepEqual(plain(sent), [['{out:Whisper}{s:"Hello you"}']]);
});

test("a reaction to chat comes at most once a second", async () => {
  const { add, chat, said, get } = start();
  add({ when: "chat:hi", does: "say", then: "Hi $user" });
  for (let at = 0; at < 5; at++) chat("hi all");
  chat("hi", 0);
  await settle();
  assert.deepEqual(said, ["Hi Noor"]);
  const gap = (rule) => get("gapOf")({ then: "", ...rule });
  assert.equal(gap({ when: "in:Shout", then: "{out:Dance}{i:1}" }), 1000);
  assert.equal(gap({ when: "key:A", then: "{out:Chat}{s:hi}" }), 1000);
  assert.equal(gap({ when: "in:UserUpdate", does: "note" }), 1000);
  assert.equal(gap({ when: "key:A", then: "{out:Dance}{i:1}" }), 250);
});

test("a message is blocked or changed only when its field passes", () => {
  const { add, chat, failures } = start();
  add({ when: "in:Shout", does: "block", then: "", field: "user", how: "is", value: "noor" });
  add({ when: "in:Chat", does: "replace", then: 'text = "Well, $user", styleId = 5', field: "styleId", how: "less", value: "3" });
  assert.equal(chat("x", 1, "Shout").blocked, true);
  assert.equal(chat("x", 0, "Shout").blocked, false);
  assert.deepEqual(plain(chat("x").replaced), [{ text: "Well, Noor", styleId: 5 }]);
  add({ when: "in:Whisper", does: "replace", then: "styleId = red" });
  add({ when: "in:Whisper", does: "replace", then: "colour = 1" });
  assert.deepEqual(chat("x", 1, "Whisper").replaced, []);
  assert.deepEqual(failures.map((error) => error.message), ['styleId can not be "red"', "Whisper has no field colour"]);
});

test("changes are read with quotes and commas", () => {
  const parse = start().get("parseChanges");
  assert.deepEqual(plain(parse('text = "a, \\"b\\"" , x=1')), [["text", 'a, "b"'], ["x", "1"]]);
  assert.deepEqual(plain(parse("text = ")), [["text", ""]]);
  for (const wrong of ["", "text", "= 3", 'text = "a" b', "a = 1 b, 2"]) assert.equal(parse(wrong), null, wrong);
});

test("what others typed does not become a command of the hotel", async () => {
  const { add, chat, said, sent, failures } = start();
  add({ when: "in:Chat", does: "say", then: "$text" });
  add({ when: "in:Shout", then: "{out:Chat}{s:$text}{i:0}{i:-1}" });
  chat(":pickall");
  chat(":pickall", 1, "Shout");
  await settle();
  assert.deepEqual([said, plain(sent), failures.length], [[], [], 2]);
});

test("a trigger that is turned off or removed while it waits does nothing", async () => {
  const { add, chat, said, get } = start();
  add({ when: "in:Chat", does: "say", then: "one" });
  add({ when: "in:Shout", does: "say", then: "two" });
  chat("x");
  chat("x", 1, "Shout");
  get("rules")[0].on = false;
  get("rules").splice(1, 1);
  await settle();
  assert.deepEqual(said, []);
});
