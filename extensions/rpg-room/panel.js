const ext = oc.extension();
const { MAX, data, story, options, pick, ask, cancel, roomId } = ext.parts;

// What the pages share: which things are picked, and small helpers.
const chosen = ext.state({ who: 0, line: 0, answer: 0, quest: 0, step: 0 });

const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    ext.ui.toast(error.message);
  }
}, "a button");

const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
// What a story may not hold is left out as it is typed. Control characters first, as they can hide the rest.
const clean = (words, max) => String(words).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "").replace(/\$+\{|%+(?=\w+%)/g, "").slice(0, max);
const cleanFlag = (words, negated = false) => (negated && words.startsWith("!") ? "!" : "") + words.toLowerCase().replace(/[^a-z0-9 _-]/g, "").slice(0, MAX.flag);

const characters = () => story()?.characters ?? [];
const quests = () => story()?.quests ?? [];
const byId = (items, id) => items.find((each) => each.id === id) ?? items[0];
const who = () => byId(characters(), chosen.who);
const quest = () => byId(quests(), chosen.quest);

// A field follows what is picked, and is left alone while it is typed in.
function fill(view, name, of, value) {
  const key = `${data.opened} ${of}`;
  if (view.filled.get(name) === key) return;
  view.filled.set(name, key);
  view.fill(name, value);
}
// A field that writes into the story as it is typed in. `target` is what it belongs to, if there is such a thing.
const typing = (view, name, target, run) =>
  view.typed(name, (words) => {
    const item = target();
    if (item && view.filled.has(name)) run(item, words);
    data.version++;
  });

const where = () => (ext.game.me?.x == null ? null : ext.game.me);
// Waits for a click in the room, as long as this room and this window last.
function choose(what, run) {
  const room = roomId();
  if (!room) throw new Error("Go into a room first");
  ask(what, (found) => room === roomId() && act(() => run(found))());
}
const picking = () => (pick.what ? (pick.what === "tile" ? "Click a tile" : "Click a furni") : "");
const show = () => (options.on = true);

ext.parts = { ...ext.parts, chosen, act, many, clean, cleanFlag, characters, quests, who, quest, fill, typing, where, choose, picking, stopPicking: cancel, show };
