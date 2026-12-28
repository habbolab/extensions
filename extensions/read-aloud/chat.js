const ext = oc.extension();
const { voiceFor, tidy, speaker, localVoices, languageOf } = ext.parts;

// People who were already there come in one list right after you do.
const ARRIVING = 3000;
const FRESH = 60_000;
// Who tells what happens in the room.
const NARRATOR = "";

const preferred = () => {
  const own = (navigator.language ?? "en").slice(0, 2).toLowerCase();
  return localVoices().some((voice) => languageOf(voice) === own) ? own : "en";
};
const settings = ext.state(
  { on: false, talk: true, whisper: true, private: true, events: false, names: true, only: false, rate: 1, volume: 1, limit: 5, language: "", people: {} },
  { persist: true },
);
const heard = ext.state({ last: "", count: 0 });
const language = () => settings.language || preferred();
const person = (name) => settings.people[name] ?? {};
const wanted = (name) => !settings.only || Boolean(person(name).read);
const voiceOf = (name) => voiceFor(name, person(name), language());

const queue = speaker({ limit: () => settings.limit, rate: () => settings.rate, volume: () => settings.volume, changed: () => heard.count++ });
function read(name, text) {
  heard.last = text;
  queue.say({ text: tidy(text), ...voiceOf(name) });
}
const line = (name, text) => (settings.names ? `${name}: ${text}` : text);
const ignored = (id) => ext.game.engine?.sessionDataManager?.isIgnored(id);

ext.game.on("message", ({ type, user, text }) => {
  if (!settings.on || user?.kind !== "user" || user.id === ext.game.me?.id || ignored(user.id)) return;
  if (!settings[type === "whisper" ? "whisper" : "talk"] || !wanted(user.name)) return;
  read(user.name, line(user.name, text));
});

ext.packets.intercept("in", "NewConsole", ({ values: { chatId, senderId, senderName, messageText, secondsSinceSent } }) => {
  // What was sent while you were gone comes at the login, all at once.
  if (!settings.on || !settings.private || chatId <= 0 || senderId === ext.game.me?.id || secondsSinceSent * 1000 >= FRESH) return;
  if (messageText && wanted(senderName)) read(senderName, line(senderName, messageText));
});

let entered = 0;
const names = new Map();
ext.game.on("roomEnter", () => {
  entered = Date.now();
  names.clear();
  queue.stop();
});
ext.game.on("roomLeave", () => queue.stop());
const happened = (name, what) => settings.on && settings.events && wanted(name) && read(NARRATOR, `${name} ${what}`);
ext.game.on("userJoin", ({ user }) => {
  if (user?.kind !== "user" || user.id === ext.game.me?.id) return;
  names.set(user.index, user.name);
  if (Date.now() - entered > ARRIVING) happened(user.name, "came in");
});
ext.game.on("userLeave", ({ user, index }) => {
  const name = user?.kind === "user" ? user.name : names.get(index);
  names.delete(index);
  if (name && name !== ext.game.me?.name) happened(name, "left");
});

const turn = (on) => {
  settings.on = on;
  if (!on) queue.stop();
};
ext.own(() => queue.stop());

ext.parts = { ...ext.parts, settings, heard, language, person, voiceOf, read, queue, turn };
