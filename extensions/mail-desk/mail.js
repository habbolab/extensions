const ext = oc.extension();

const PAGE_PAUSE = 800;
const FRIEND_PAUSE = 1200;
const ANSWER = 6000;
const OLDER_PAGES = 10;
const LONGEST = 128;
const MOST_TEMPLATES = 40;
const SAME = 120_000;

// What was read this session, by friend: a Map of message id to { id, friend, mine, name, text, time }. Never written anywhere.
const talks = new Map();
const templates = ext.list("templates", { persist: true, max: MOST_TEMPLATES });
// work: the friend being read, or all of them. read: friends whose oldest messages are in.
const state = ext.state({ work: "", done: 0, total: 0, version: 0, friends: 0 });
const complete = new Set();
let friendList = null;
let messenger = null;
let stopped = false;

const sleep = (ms) => new Promise((done) => ext.setTimeout(done, ms));
const plain = (text) => String(text).replace(/\s+/g, " ").trim();
const me = () => ext.game.engine?.sessionDataManager?.userId ?? ext.game.me?.id ?? 0;

// The client has the friend list and the messenger already.
function connect() {
  const context = ext.ui.windowManager?.context;
  const want = (name, keep) => {
    const Id = oc.class(name);
    if (Id) context?.queueInterface(new Id(), (_, found) => keep(found));
  };
  if (!friendList) want("IIDHabboFriendList", (found) => (friendList = found));
  if (!messenger) want("IIDHabboMessenger", (found) => (messenger = found));
}
const friends = () => (friendList?.getFriends() ?? []).filter(({ id }) => id > 0).sort((a, b) => a.name.localeCompare(b.name));
const friendOf = (id) => friends().find((each) => each.id === id) ?? null;

function add(friend, { messageId, senderId, senderName, text, secondsSinceSent }) {
  const words = plain(text ?? "");
  if (!words) return;
  const talk = talks.get(friend) ?? talks.set(friend, new Map()).get(friend);
  const time = Date.now() - secondsSinceSent * 1000;
  const mine = senderId === me();
  // What you sent has no number until the hotel gives it back with the messages of before.
  if (mine && messageId)
    for (const [key, each] of talk) if (!each.id && each.text === words && Math.abs(each.time - time) < SAME) talk.delete(key);
  talk.set(messageId || `${time} ${words}`, { id: messageId, friend, mine, name: senderName, text: words, time });
  state.version++;
}
const fromHistory = (friend, fragment) => fragment.forEach((each) => add(friend, { messageId: each.messageId, senderId: each.senderId, senderName: each.senderName, text: each.message, secondsSinceSent: each.secondsSinceSent }));

// The answers to what is asked here are kept from the client, which would put them in its own window.
let asked = 0;
ext.packets.intercept("in", "ConsoleMessageHistory", (message) => {
  const { chatId, historyFragment } = message.values;
  if (chatId === asked) return message.block();
  fromHistory(chatId, historyFragment);
});
// Also what you type in the client's own chat.
ext.packets.intercept("out", "SendMsg", ({ args: [friend, text] }) =>
  add(friend, { messageId: "", senderId: me(), senderName: ext.game.engine?.sessionDataManager?.userName ?? "", text, secondsSinceSent: 0 }));
ext.packets.intercept("in", "NewConsole", ({ values }) => {
  // A message of your own that comes back was added when it was sent.
  if (values.confirmationId > 0) return;
  add(values.chatId, { messageId: values.messageId, senderId: values.senderId, senderName: values.senderName, text: values.messageText, secondsSinceSent: values.secondsSinceSent });
});

const oldestOf = (friend) => [...(talks.get(friend)?.values() ?? [])].filter(({ id }) => id).sort((a, b) => a.time - b.time)[0]?.id ?? "";
async function page(friend, before) {
  asked = friend;
  try {
    const answer = ext.packets.waitFor("in", "ConsoleMessageHistory", { timeout: ANSWER, where: ({ values }) => values.chatId === friend });
    ext.packets.send("GetMessengerHistory", friend, before);
    const { values } = await answer;
    return values.historyFragment;
  } catch {
    // The hotel says nothing when there is nothing.
    return [];
  } finally {
    asked = 0;
  }
}
// The newest messages of a friend, or with `older` what came before what is here, a page at a time.
async function readFriend(friend, older) {
  let before = older ? oldestOf(friend) : "";
  for (let at = 0; at < (older ? OLDER_PAGES : 1) && !stopped; at++) {
    if (at) await sleep(PAGE_PAUSE);
    const fragment = await page(friend, before);
    const known = talks.get(friend)?.size ?? 0;
    fromHistory(friend, fragment);
    if (!fragment.length || (talks.get(friend)?.size ?? 0) === known) {
      if (older) complete.add(friend);
      break;
    }
    before = oldestOf(friend);
  }
}
async function run(work, task) {
  if (state.work) return;
  stopped = false;
  Object.assign(state, { work, done: 0, total: 0 });
  try {
    await task();
  } finally {
    state.work = "";
  }
}
const readAll = () =>
  run("all", async () => {
    const all = friends();
    state.total = all.length;
    for (const { id } of all) {
      if (stopped) break;
      await readFriend(id, false);
      state.done++;
      await sleep(FRIEND_PAUSE);
    }
  });
const readOne = (friend) => run("one", () => readFriend(friend, talks.has(friend)));
const stop = () => (stopped = true);
ext.on("disconnect", () => {
  stop();
  talks.clear();
  complete.clear();
  state.version++;
});

// The messages that have all the words, newest first. friend 0 is everybody.
function search(words, friend = 0) {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const names = new Map(friends().map((each) => [each.id, each.name]));
  const found = [];
  for (const [id, talk] of talks) {
    if (friend && id !== friend) continue;
    const name = names.get(id) ?? "";
    for (const message of talk.values()) {
      const text = `${name} ${message.text}`.toLowerCase();
      if (wanted.every((word) => text.includes(word))) found.push({ ...message, with: name || message.name, key: `${id} ${message.id || message.time}` });
    }
  }
  return found.sort((a, b) => b.time - a.time);
}

const fill = (template, name) => template.replaceAll("{name}", name).slice(0, LONGEST);
function addTemplate(text) {
  const clean = plain(text).slice(0, LONGEST);
  if (!clean || templates.find((each) => each.text === clean)) return false;
  templates.push({ text: clean });
  return true;
}

// One click, one message. It is written in the client's own chat with the friend, as when typed there.
let lastSent = 0;
function send(friend, template) {
  const found = friendOf(friend);
  if (!found) throw new Error("Pick a friend");
  if (Date.now() - lastSent < 1000) return false;
  lastSent = Date.now();
  const text = fill(template, found.name);
  const chat = messenger?._mainView;
  const confirmation = chat ? chat._nextConfirmationId++ : 1;
  ext.packets.send("SendMsg", friend, text, confirmation);
  const session = ext.game.engine?.sessionDataManager;
  chat?.recordChatMessage(friend, oc.class("IlluminaChatBubbleMessage").text(text), false, 0, me(), session?.userName ?? "", session?.figure ?? "", "", confirmation);
  return true;
}

ext.parts = { ...ext.parts, talks, templates, mail: state, complete, connect, friends, friendOf, readAll, readOne, stop, search, fill, addTemplate, send, LONGEST };
