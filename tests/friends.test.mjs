import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { load, settle } from "./fake.mjs";

const DAY = 86_400_000;
const plain = (value) => JSON.parse(JSON.stringify(value));
const friend = (id, name, more) => ({ id, name, figure: "hd-180-1", motto: "", online: false, followingAllowed: false, categoryId: 0, relationshipStatus: 0, ...more });

async function whole() {
  const all = load("friends/store.js", { game: { me: { id: 1, name: "Muts" }, room: { id: 1, users: [] } } });
  const { ext, oc } = all;
  Object.assign(ext, { setInterval: () => () => {}, list: () => ({ push() {}, toArray: () => [] }) });
  oc.session = { server: "hhus" };
  const context = { oc, console, document: { hidden: false, hasFocus: () => true }, window: {} };
  for (const file of ["listen.js", "clean.js"]) runInNewContext(`(function () {\n${readFileSync(new URL(`../extensions/friends/${file}`, import.meta.url), "utf8")}\n})();`, context);
  all.fire("in", "UserObject", { values: { id: 1 } });
  const give = (...friends) => all.fire("in", "FriendListFragment", { values: { totalFragments: 1, fragmentNo: 0, friendFragment: friends } });
  const update = (more) => all.fire("in", "FriendListUpdate", { values: { cats: [], addedFriends: [], updatedFriends: [], removedFriendIds: [], ...more } });
  const profile = (userId, days) => all.fire("in", "ExtendedProfile", { values: { data: { userId, lastAccessSinceInSeconds: days < 0 ? -1 : days * 86_400 } } });
  return { ...all, give, update, profile, parts: ext.parts, store: ext.parts.store };
}
const names = (list) => plain(list).map(({ name }) => name);

test("only what the hotel told makes somebody long gone", async () => {
  const { give, profile, store } = await whole();
  give(friend(2, "Noor"), friend(3, "Pompon"), friend(4, "Vlechtje", { online: true }), friend(5, "Zeno"), friend(-6, "A group"));
  assert.equal(store.live.size, 4);
  assert.deepEqual(names(store.unasked(365)), ["Noor", "Pompon", "Zeno"]);
  assert.deepEqual(names(store.idle(365)), []);
  profile(2, 400);
  profile(3, 20);
  profile(5, -1);
  assert.deepEqual(names(store.idle(365)), ["Noor"]);
  assert.deepEqual(names(store.idle(10)), ["Noor", "Pompon"]);
  assert.deepEqual(names(store.unasked(365)), []);
  assert.equal(store.idle(365, Date.now() + 8 * DAY).length, 0, "an old answer does not count");
  assert.deepEqual(names(store.unasked(365, Date.now() + 8 * DAY)), ["Noor", "Zeno"], "who was online not long ago need not be asked");
});

test("going offline is when somebody was last online", async () => {
  const { give, update, store, parts } = await whole();
  give(friend(2, "Noor", { online: true }));
  assert.equal(parts.lastOf(store.live.get(2)), "now");
  update({ updatedFriends: [friend(2, "Noor")] });
  assert.equal(parts.lastOf(store.live.get(2)), "just now");
  update({ updatedFriends: [friend(2, "Noor", { online: true })] });
  assert.match(parts.lastOf(store.live.get(2)), /^since \d\d:\d\d$/);
});

test("removing goes one by one, keeps who came online and stops in another room", async () => {
  const { ext, give, update, profile, store, parts } = await whole();
  give(...[2, 3, 4, 5].map((id) => friend(id, `Friend ${id}`)));
  for (const id of [2, 3, 4, 5]) profile(id, 400);
  const sent = [];
  let answer = null;
  ext.packets.waitFor = (_, name, { where }) => new Promise((done) => (answer = (values) => where({ values }) && done()));
  ext.packets.send = (text) => {
    const id = Number(/\{i:1\}\{i:(\d+)\}$/.exec(text)[1]);
    sent.push(id);
    if (id === 2) update({ updatedFriends: [friend(3, "Friend 3", { online: true })] });
    if (id === 4) ext.game.room = { id: 9, users: [] };
    setTimeout(() => {
      update({ removedFriendIds: [id] });
      answer({ removedFriendIds: [id] });
    });
  };
  await parts.remove([2, 3, 4, 5], 365);
  await settle();
  assert.deepEqual(sent, [2, 4]);
  assert.deepEqual(names(store.removed), ["Friend 4", "Friend 2"]);
  assert.equal(parts.job.note, "Stopped, you went to another room");
  assert.deepEqual([...store.live.keys()], [3, 5]);
});

test("a click on somebody starts from who gets a notice now", async () => {
  const { give, parts } = await whole();
  give(friend(2, "Noor"), friend(3, "Pompon"));
  parts.options.who = "all";
  parts.toggle(2);
  assert.equal(parts.options.who, "some");
  assert.deepEqual([parts.wants(2), parts.wants(3)], [false, true]);
});

test("a note stays when the friend is gone", async () => {
  const { give, update, store } = await whole();
  give(friend(2, "Noor"), friend(3, "Pompon"));
  store.touch(2, { note: "trades plants" });
  update({ removedFriendIds: [2, 3] });
  assert.deepEqual(Object.keys(store.people), ["2"]);
});

test("who was online for a moment while others were removed stays", async () => {
  const { ext, give, update, profile, store, parts } = await whole();
  give(friend(2, "Noor"), friend(3, "Pompon"));
  for (const id of [2, 3]) profile(id, 400);
  const sent = [];
  ext.packets.waitFor = () => Promise.resolve();
  ext.packets.send = (text) => {
    sent.push(Number(/\{i:(\d+)\}$/.exec(text)[1]));
    update({ updatedFriends: [friend(3, "Pompon", { online: true })] });
    update({ updatedFriends: [friend(3, "Pompon")] });
  };
  await parts.remove([2, 3], 365);
  assert.deepEqual(sent, [2]);
  assert.equal(store.live.get(3).online, false);
});
