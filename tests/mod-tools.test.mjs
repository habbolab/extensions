import test from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const start = ({ level = 4, rules = null, group = false } = {}) => {
  const levels = { 1: 0, 2: 1, 3: 4, 4: 0 };
  const users = [1, 2, 3, 4].map((index) => ({ index, id: index * 10, name: `P${index}`, kind: "user" }));
  const did = [];
  const session = {
    roomControllerLevel: level,
    isRoomOwner: level === 4,
    isGuildRoom: group,
    roomModerationSettings: rules && { whoCanMute: rules[0], whoCanKick: rules[1], whoCanBan: rules[2] },
    userDataManager: { getUserDataByIndex: () => ({ isModerator: false }) },
    muteUser: (...args) => did.push(["mute", ...args]),
    kickUser: (...args) => did.push(["kick", ...args]),
    banUserWithDuration: (...args) => did.push(["ban", ...args]),
  };
  const engine = {
    activeRoomId: 5,
    getRoomObject: (room, index) => ({ getModel: () => ({ getNumber: () => levels[index] }) }),
    catalog: { friendList: { _view: {}, getFriend: (id) => (id === 40 ? {} : null) } },
  };
  const game = { room: { id: 5, users }, me: { id: 1 }, session, engine };
  const loaded = load(["mod-tools/mod-tools.js", "mod-tools/order.js"], { game });
  return { ...loaded, parts: loaded.ext.parts, did, users };
};
const all = (parts) => ["mute", "kick", "ban"].filter(parts.may).join(" ");

test("mod tools follow the settings of the room for who may do what", () => {
  assert.equal(all(start({ level: 4 }).parts), "mute kick ban");
  assert.equal(all(start({ level: 1 }).parts), "");
  assert.equal(all(start({ level: 1, rules: [1, 1, 0] }).parts), "mute kick");
  assert.equal(all(start({ level: 0, rules: [1, 2, 1] }).parts), "kick");
  assert.equal(all(start({ level: 3, group: true, rules: [4, 5, 1] }).parts), "mute kick");
  assert.equal(all(start({ level: 3, rules: [4, 5, 1] }).parts), "");
});

test("mod tools ask before a kick or a ban, and leave the owner alone", async () => {
  const { parts, ext, users, did } = start();
  const asked = [];
  let yes = false;
  ext.ui.confirm = async (question) => (asked.push(question), yes);
  assert.equal(await parts.order("kick", users[0]), false);
  yes = true;
  await parts.order("kick", users[0]);
  parts.settings.length = "day";
  await parts.order("ban", users[0]);
  await parts.order("ban", users[2]);
  assert.deepEqual(did, [["kick", 10], ["ban", 10, "RWUAM_BAN_USER_DAY"]]);
  assert.deepEqual(asked, ["Kick P1, in Room 5?", "Kick P1, in Room 5?", "Ban P1 for a day, in Room 5?"]);
});

test("mod tools do nothing once you left the room, or they did, while it was asked", async () => {
  const { parts, ext, users, did, fire } = start();
  let answer;
  ext.ui.confirm = () => new Promise((done) => (answer = done));
  const first = parts.order("kick", users[0]);
  users.shift();
  answer(true);
  await first;
  const second = parts.order("kick", users[0]);
  fire("out", "OpenFlatConnection");
  answer(true);
  await second;
  await settle(1);
  assert.deepEqual(did, []);
});

test("a click spares friends and people with rights", () => {
  const { parts, users, ext } = start();
  assert.deepEqual(users.map(parts.spared), ["", "has rights here", "has rights here", "is your friend"]);
  ext.game.engine.catalog.friendList._view = null;
  assert.match(parts.spared(users[0]), /not read/);
});

test("the card never moves to another person when the chosen one leaves", () => {
  const { ext, users, run } = start();
  const card = [];
  const clicked = [];
  class View {
    constructor({ pages }) {
      this.pages = pages;
      this.state = { watch: () => {} };
      ext.parts.page = pages.people;
    }
  }
  ext.parts.View = View;
  ext.parts.xml = {};
  ext.parts.click = { to: "" };
  ext.parts.order = (name, person) => clicked.push([name, person.id]);
  run("mod-tools/desk.js");
  const view = { tables: { people: { show: () => {} } }, card: (_, options) => card.push(options) };
  const draw = () => (ext.parts.page.draw(view), card.at(-1));
  users[0].name = "Anna";
  users[3].name = "Bo";
  assert.equal(draw().title, "Anna");
  users.push({ index: 5, id: 50, name: "Aaron", kind: "user" });
  assert.equal(draw().title, "Anna");
  users.shift();
  const gone = draw();
  assert.deepEqual([gone.title, gone.buttons], ["Left the room", undefined]);
});

test("a click asks again in another room", async () => {
  const { ext, users, run, did } = start();
  const asked = [];
  let changed;
  let click;
  ext.ui.confirm = async (question) => (asked.push(question), true);
  ext.wrap = (type, method, fn) => (click = fn);
  ext.parts.click = { to: "", watch: (fn) => (changed = fn) };
  run("mod-tools/clicks.js");
  let target = users[0].index;
  users.push({ index: 5, id: 50, name: "P5", kind: "user" });
  const canvas = { getRoomObjectsAtPoint: () => [{ getType: () => "user", getId: () => target }] };
  ext.game.engine.getActiveRoomActiveCanvas = () => canvas;
  ext.game.engine.getSelectedObjectData = () => null;
  const turn = async (to) => {
    ext.parts.click.to = to;
    changed("to", to);
    if (to) click.call(canvas, () => {}, 0, 0, "click");
    await settle(1);
  };
  await turn("kick");
  await turn("");
  target = 5;
  await turn("kick");
  assert.equal(asked.length, 2);
});
