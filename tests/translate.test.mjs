import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const FILES = ["engine", "lines"].map((name) => `translate/${name}.js`);
const WORDS = { "hola amigos": "hello friends", "hello friends": "hola amigos", "hola": "hola!" };
const start = (options = {}, { fetches = [], reply = () => [200, {}], confirm = true } = {}) => {
  const loaded = load(FILES, { game: { room: { id: 1, users: [{ index: 0, id: 1, name: "Muts", kind: "user" }, { index: 1, id: 2, name: "Noor", kind: "user" }, { index: 2, id: 3, name: "Bot", kind: "bot" }] }, me: { id: 1 } } });
  const { ext, context } = loaded;
  const asked = [];
  Object.assign(context, {
    URL, AbortController,
    fetch: async (url, init) => {
      fetches.push([url, JSON.parse(init.body)]);
      const [status, said] = await reply(JSON.parse(init.body));
      return { ok: status === 200, status, json: async () => said };
    },
  });
  ext.ui.confirm = async (text) => asked.push(text) && confirm;
  Object.assign(ext.parts.options, { read: "en", speak: "es", ...options });
  return { ...loaded, ...ext.parts, fetches, asked };
};
const browser = (context, { state = "available", calls = [], sure = 0.9, broken = false } = {}) => {
  context.LanguageDetector = { availability: async () => state, create: async () => ({ detect: async (text) => [{ detectedLanguage: /hola/.test(text) ? "es" : "en", confidence: sure }] }) };
  context.Translator = {
    availability: async () => state,
    create: async ({ sourceLanguage, targetLanguage }) => ({ translate: async (text) => {
      calls.push([sourceLanguage, targetLanguage, text]);
      if (broken) throw new Error("no");
      return WORDS[text] ?? text;
    } }),
  };
  return calls;
};
const mine = { server: true, address: "https://my.test/", agreed: "https://my.test" };

test("the browser translates, and a line is asked for once", async () => {
  const { ask, context, fetches } = start(mine);
  const calls = browser(context);
  const [one, two] = await Promise.all([ask("hola amigos", "en", "es"), ask("hola amigos", "en", "es")]);
  assert.equal(one.text, "hello friends");
  assert.equal(two.text, "hello friends");
  await ask("hola amigos", "en", "es");
  assert.equal(calls.length, 1);
  assert.equal(fetches.length, 0);
});

test("a line in your own language, or one that says the same, is left alone", async () => {
  const { ask, context } = start();
  const calls = browser(context);
  assert.equal((await ask("hello friends", "en", "es")).same, true);
  assert.equal(calls.length, 0);
  assert.equal((await ask("hola", "en", "es")).same, true);
});

test("without a translator nothing is sent anywhere", async () => {
  for (const options of [{}, { server: true, address: "https://my.test" }, { ...mine, address: "https://other.test" }, { ...mine, server: false }]) {
    const { ask, able, fetches } = start(options);
    assert.equal(able(), false);
    await assert.rejects(ask("hola amigos", "en", "es"), /No translator/);
    assert.equal(fetches.length, 0);
  }
});

test("a language that is not there yet is named, and downloaded when asked", async () => {
  const { ask, context, work, download } = start();
  browser(context, { state: "downloadable" });
  await assert.rejects(ask("hola amigos", "en", "es"), /Spanish is not downloaded/);
  assert.equal(work.needs.map(({ kind, state }) => `${kind} ${state}`).sort().join(), "detector needed,pair needed");
  await download();
  assert.equal(work.needs.length, 0);
  assert.equal((await ask("hola amigos", "en", "es")).text, "hello friends");
});

test("a server is used only after a yes to that address", async () => {
  const no = start({ address: "https://my.test/translate" }, { confirm: false });
  assert.equal(await no.useServer(), false);
  assert.equal(no.serverOn(), false);
  const yes = start({ address: "https://my.test/translate/", key: "k" }, { reply: () => [200, { translatedText: "hello friends", detectedLanguage: { language: "es" } }] });
  await yes.useServer();
  assert.match(yes.asked[0], /https:\/\/my\.test\./);
  assert.equal((await yes.ask("hola amigos", "en", "es")).from, "es");
  assert.deepEqual(yes.fetches, [["https://my.test/translate", { q: "hola amigos", source: "auto", target: "en", format: "text", api_key: "k" }]]);
  for (const address of ["http://my.test", "my.test", "https://me:secret@my.test", ""]) await assert.rejects(start({ address }).useServer(), /with https/);
});

test("a busy server is left alone for a while, a language it does not have is not", async () => {
  const busy = start(mine, { reply: () => [429, {}] });
  for (const text of ["hola uno", "hola dos"]) await assert.rejects(busy.ask(text, "en", "es"), /busy/);
  assert.equal(busy.fetches.length, 1);
  const lacking = start(mine, { reply: () => [400, { error: "es is not supported" }] });
  for (const text of ["hola uno", "hola dos"]) await assert.rejects(lacking.ask(text, "en", "es"), /not supported/);
  assert.equal(lacking.fetches.length, 2);
});

test("a translator that fails gives way to the server", async () => {
  const { ask, context, fetches } = start(mine, { reply: () => [200, { translatedText: "hello friends" }] });
  browser(context, { broken: true });
  assert.equal((await ask("hola amigos", "en", "es")).text, "hello friends");
  assert.equal(fetches.length, 1);
  const alone = start();
  browser(alone.context, { broken: true });
  await assert.rejects(alone.ask("hola amigos", "en", "es"), /failed/);
});

test("when a room talks too fast the oldest lines are left out, what you say is not", async () => {
  const { ask, context } = start();
  const calls = browser(context);
  const own = ask("hello friends", "es", "en", { mine: true });
  const all = Array.from({ length: 30 }, (_, at) => ask(`hola ${at}`, "en", "es").then(() => at, () => null));
  const done = (await Promise.all(all)).filter((at) => at !== null);
  assert.equal((await own).text, "hola amigos");
  assert.equal(done.length, 12);
  assert.equal(done.at(-1), 29);
  assert.equal(calls.length, 13);
});

test("the text of a bubble", () => {
  const { plainOf, shown, leadOf, fitted } = start();
  assert.equal(plainOf("@red@ hola [b]amigos[/b]\rque tal"), "hola amigos que tal");
  assert.equal(plainOf("<b>hola</b> &lt;3", true), "hola <3");
  assert.equal(shown("@red@ hola", "hi", false, "both"), "@red@ hola\nhi");
  assert.equal(shown("@red@ hola", "hi", false, "only"), "@red@ hi");
  assert.equal(shown("hola", "<a href='event:x'>hi</a>", true, "only"), "&lt;a href='event:x'&gt;hi&lt;/a&gt;");
  assert.equal(leadOf(":tell Noor hola", ":tell", [":shout"]), ":tell Noor ");
  assert.equal(leadOf(":shout hola", ":tell", [":shout"]), ":shout ");
  assert.equal(leadOf("hola", ":tell", [":shout"]), "");
  for (const text of [":sit", ".hi", ";copy", ":tell Noor"]) assert.equal(leadOf(text, ":tell", [":shout"]), null);
  assert.equal(fitted("one two three", 9), "one two");
  assert.equal(fitted("one two", 9), "one two");
});

test("what you say is shown first, and said with the next Enter", async () => {
  const { wraps, context, options } = start({ own: true });
  browser(context);
  const out = [];
  const view = { _chatModeIdWhisper: ":tell", _chatModeIdShout: ":shout", _chatModeIdSpeak: ":speak", _inputField: { text: ":tell Noor hello friends", setSelection() {}, requestChangeEvent() {} } };
  const enter = async () => {
    wraps.get("RoomChatInputView.sendChatFromInputField").call(view, () => out.push(view._inputField.text), false);
    await settle(20);
  };
  await enter();
  assert.deepEqual(out, []);
  assert.equal(view._inputField.text, ":tell Noor hola amigos");
  await enter();
  assert.deepEqual(out, [":tell Noor hola amigos"]);
  options.own = false;
  view._inputField.text = "hello friends";
  await enter();
  assert.equal(out.at(-1), "hello friends");
  view._inputField.text = ":t hello friends";
  await enter();
  assert.equal(out.length, 2);
  assert.equal(view._inputField.text, "hola amigos");
});

test("only what others say is translated, wired and bots when chosen", async () => {
  const { wraps, context, options, lines } = start();
  browser(context);
  const chat = { chatStyleLibrary: { getStyle: (id) => ({ isNotification: id === 34 }) }, fixHtml() {} };
  const say = async (userId, style = 0) => {
    options.show = "window";
    const before = lines.length;
    wraps.get("HabboFreeFlowChat.insertChat").call(chat, () => {}, { chatType: 0, userId, style, text: "hola amigos" });
    await settle(10);
    return lines.length - before;
  };
  assert.deepEqual([await say(0), await say(1), await say(2), await say(1, 34)], [0, 1, 0, 0]);
  Object.assign(options, { bots: true, wired: true });
  assert.deepEqual([await say(2), await say(0, 34)], [1, 1]);
});
