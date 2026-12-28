import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const FILES = ["photo", "options", "people", "draw", "clicks", "quiet", "steps", "walk"].map((name) => `comfort/${name}.js`);
const MUTS = { roomObjectId: 0, webID: 1, name: "Muts", type: 1 };
const NOOR = { roomObjectId: 1, webID: 2, name: "Noor", type: 1 };
const PET = { roomObjectId: 2, webID: 2, name: "Vlechtje", type: 2 };
const start = (users = []) => {
  const people = [MUTS, NOOR, PET];
  const engine = {
    activeRoomId: 5,
    sessionDataManager: { userId: 1 },
    getActiveRoomIsPlayingGame: () => false,
    getSelectedObjectData: () => null,
    getRoomObjectCategory: (type) => ({ user: 100, pet: 100, room: 0 })[type] ?? 10,
  };
  const session = { userDataManager: { getUserDataByIndex: (index) => people[index] } };
  const loaded = load(FILES, { game: { engine, session, room: { id: 5, users, item: () => ({ name: "Chair" }) } } });
  return { ...loaded, parts: loaded.ext.parts };
};
const object = (type, id = 1) => ({ getType: () => type, getId: () => id });
const click = (more = {}) => ({ type: "click", eventId: "1", altKey: false, ctrlKey: false, shiftKey: false, ...more });

test("comfort hides who is on the list, wherever and whatever they are called now, but never yourself", () => {
  const { parts } = start([{ id: 2, name: "Noor", kind: "user" }]);
  assert.equal(parts.isHidden(NOOR), false);
  parts.hide({ name: " noor " });
  assert.equal(parts.always[0].id, 2);
  assert.equal(parts.isHidden({ ...NOOR, name: "Noor2" }), true);
  assert.equal(parts.isHidden({ ...NOOR, webID: 9 }), false);
  assert.equal(parts.isHidden(PET), false, "a pet can have the id of a person");
  parts.hide({ name: "Muts" });
  parts.options.users = true;
  assert.equal(parts.isHidden(MUTS), false);
  parts.show({ id: 2, name: "Noor", kind: "user" });
  assert.equal(parts.always.length, 1);
});

test("comfort lets a click through people, unless Alt is held", () => {
  const { parts, wraps } = start();
  const press = wraps.get("RoomObjectEventHandler.processRoomCanvasMouseEvent");
  const got = [];
  const next = (event) => got.push(event);
  press(next, click(), object("user"));
  assert.equal(got.length, 1);
  parts.options.through = true;
  press(next, click(), object("user"));
  assert.equal(got.length, 1);
  press(next, click({ type: "rollOver" }), object("user"));
  press(next, click(), object("room"));
  press(next, click({ altKey: true }), object("user"));
  assert.equal(got.length, 4);
  assert.equal(got[3].altKey, false);
});

test("comfort hides one furni for each click, and the click does nothing else", () => {
  const { parts, wraps } = start();
  const press = wraps.get("RoomObjectEventHandler.processRoomCanvasMouseEvent");
  const got = [];
  const keys = { altKey: true, shiftKey: true };
  parts.options.furni = true;
  for (const each of [object("chair", 7), object("rug", 8), object("room")]) press((event) => got.push(event), click(keys), each);
  assert.deepEqual([...parts.furni].map(({ id, name }) => [id, name]), [[7, "Chair"]]);
  assert.equal(got.length, 0);
});

test("comfort turns instead of walking, and only then", () => {
  const { parts, wraps, sent } = start();
  const press = wraps.get("RoomObjectEventHandler.processRoomCanvasMouseEvent");
  const walkTo = wraps.get("RoomObjectEventHandler.walkTo");
  const walked = [];
  const walk = () => walkTo((x, y) => walked.push([x, y]), 3, 4);
  parts.options.turn = true;
  press(walk, click({ altKey: true }), object("room"));
  assert.equal(walked.length, 0);
  assert.equal(sent[0][0], "LookTo");
  press(walk, click(), object("room"));
  assert.deepEqual(walked, [[3, 4]]);
});

test("comfort only keeps back the turn that comes with choosing somebody, and your typing", () => {
  const { parts, wraps, fire } = start();
  const choose = () => {
    let blocked;
    wraps.get("RoomObjectEventHandler.setSelectedAvatar")(() => (blocked = fire("out", "LookTo").blocked));
    return blocked;
  };
  assert.equal(choose(), false);
  parts.options.still = true;
  assert.equal(choose(), true);
  assert.equal(fire("out", "LookTo").blocked, false);
  assert.equal(fire("out", "StartTyping").blocked, false);
  parts.options.typing = true;
  assert.equal(fire("out", "StartTyping").blocked, true);
});

test("comfort keeps the chat of who is hidden, and of wired, out of sight", () => {
  const { parts, wraps } = start();
  const said = (item) => {
    let shown = false;
    wraps.get("HabboFreeFlowChat.insertChat")(() => (shown = true), { chatType: 0, style: 0, userId: 1, ...item });
    return shown;
  };
  assert.equal(said({}), true);
  parts.hide({ id: 2, name: "Noor" });
  assert.equal(said({}), false);
  assert.equal(said({ style: 34 }), true);
  parts.options.wiredChat = true;
  assert.equal(said({ userId: 0, style: 34 }), false);
  assert.equal(said({ userId: 0 }), true);
  parts.options.petChat = true;
  assert.equal(said({ userId: 2 }), false);
});

test("comfort walks the way the keys point on the screen", () => {
  const { towards } = start().parts;
  const [up, right, down] = [[-1, -1], [1, -1], [1, 1]];
  const plain = (value) => [...value].map((each) => each + 0);
  assert.deepEqual(plain(towards([up])), [-1, -1]);
  assert.deepEqual(plain(towards([up, right])), [0, -1]);
  assert.deepEqual(plain(towards([up, right], true)), [-1, 0]);
  assert.deepEqual(plain(towards([up, down])), [0, 0]);
});
