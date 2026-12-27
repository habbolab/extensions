import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { load, settle } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const MINUTE = 60_000;

async function started() {
  const walked = [];
  const listeners = {};
  const all = load("rooms/store.js", { game: { on: (type, run) => (listeners[type] = run), me: { id: 1, name: "Muts", x: 4, y: 6 }, room: null, walk: (...tile) => walked.push(tile) } });
  const { ext, oc } = all;
  const bitmap = () => Promise.reject(new Error("no picture"));
  Object.assign(ext, { setInterval: () => () => {}, images: {}, ui: { bitmap, toast: (text) => all.toasts.push(text), xml: { node: () => "" } } });
  const clock = { now: 1_000_000_000 };
  class Now extends Date {
    static now = () => clock.now;
  }
  for (const file of ["visits.js", "look.js"]) runInNewContext(`(function () {\n${readFileSync(new URL(`../extensions/rooms/${file}`, import.meta.url), "utf8")}\n})();`, { oc, console, Date: Now });
  all.fire("in", "UserObject", { values: { id: 1 } });
  return { ...all, walked, clock, game: (type, event = {}) => listeners[type](event), parts: ext.parts, store: ext.parts.store };
}
const guest = (flatId, roomName, more) => ({ flatId, roomName, ownerName: "Noor", description: "", userCount: 1, maxUserCount: 25, doorMode: 0, officialRoomPicRef: null, habboGroupId: 0, groupName: "", ...more });

test("a visit counts once and its time goes on until you leave", async () => {
  const { game, fire, clock, store, parts } = await started();
  game("roomEnter", { id: 5 });
  fire("in", "GetGuestRoomResult", { values: { data: guest(5, "Neon Arcade", { habboGroupId: 77, groupName: "Crew" }) } });
  fire("in", "GetGuestRoomResult", { values: { data: guest(6, "Somewhere else") } });
  clock.now += 10 * MINUTE;
  game("roomEnter", { id: 5 });
  clock.now += 5 * MINUTE;
  assert.equal(parts.here.about.group, 77);
  game("roomEnter", { id: 7 });
  clock.now += MINUTE;
  game("roomLeave");
  clock.now += 60 * MINUTE;
  const { name, owner, visits, time } = store.room(5);
  assert.deepEqual([name, owner, visits, time], ["Neon Arcade", "Noor", 1, 15 * MINUTE]);
  assert.equal(store.room(7).time, MINUTE);
  assert.equal(store.room(6), undefined);
  assert.equal(parts.here.id, 0);
});

test("the oldest rooms go, the ones with a spot stay", async () => {
  const { store } = await started();
  store.visit(1, 1);
  store.mark(1, "Door", 2, 3);
  for (let id = 2; id < 2002; id++) store.rooms[id] = { visits: 1, last: id };
  store.visit(2002, 2002);
  assert.equal(Object.keys(store.rooms).length, 2000);
  assert.ok(store.room(1));
  assert.deepEqual([store.room(2), store.room(3)], [undefined, undefined]);
  assert.ok(store.room(2002));
});

test("kept rooms come back from their text", async () => {
  const one = (await started()).store;
  one.keep({ id: 5, name: "Neon; Arcade", owner: "Noor", note: "games;\nall day" });
  one.keep({ id: 6 });
  one.shift(6, -1);
  one.shift(6, -1);
  const text = one.write();
  assert.equal(text, "6\n5; Neon, Arcade; Noor; games, all day");
  const two = (await started()).store;
  assert.equal(two.read(`${text}\r\n5; twice\nnonsense\n0; zero\n\n`), 2);
  assert.deepEqual(plain(two.kept), [{ id: 6, name: "", owner: "", note: "" }, { id: 5, name: "Neon, Arcade", owner: "Noor", note: "games, all day" }]);
});

test("spots belong to a room, and the first letters are enough", async () => {
  const { game, store, parts, walked, toasts, ext } = await started();
  parts.save("Door");
  assert.equal(toasts.pop(), "You are not in a room");
  game("roomEnter", { id: 5 });
  parts.save("Door");
  ext.game.me.x = 9;
  parts.save("door");
  parts.save("Dance floor");
  assert.deepEqual(plain(store.spotsOf(5)), [{ name: "Dance floor", x: 9, y: 6 }, { name: "door", x: 9, y: 6 }]);
  parts.walk("DOOR");
  parts.walk("dan");
  parts.walk("roof");
  assert.deepEqual(plain(walked), [[9, 6], [9, 6]]);
  assert.match(toasts.pop(), /no spot roof/);
  game("roomEnter", { id: 6 });
  parts.walk("door");
  assert.equal(walked.length, 2);
});

test("only the answer to its own search is kept from the navigator", async () => {
  const { fire, parts, sent } = await started();
  const answer = (code, words, rooms) => fire("in", "NavigatorSearchResultBlocks", { values: { searchResult: { searchCodeOriginal: code, filteringData: words, blocks: [{ guestRooms: rooms }] } } });
  assert.equal(answer("popular", "", []).blocked, false);
  const real = parts.look("popular");
  assert.deepEqual(plain(sent.at(-1)), ["NewNavigatorSearch", "popular", ""]);
  assert.equal(answer("hotel_view", "x", []).blocked, false);
  assert.equal(answer("popular", "", [guest(1, "A"), guest(2, "B"), guest(2, "B"), guest(3, "Closed", { doorMode: 1 })]).blocked, true);
  await real;
  assert.equal(parts.found.rooms.length, 3);
  const seen = [parts.found.id];
  for (let at = 0; at < 3; at++) {
    parts.next();
    seen.push(parts.found.id);
  }
  assert.ok(!seen.includes(3), "a closed room is not the next one");
  assert.ok(seen.every((id, at) => at === 0 || id !== seen[at - 1]));
  await settle();
});
