import { test } from "node:test";
import assert from "node:assert/strict";
import { load, settle } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
function choreography({ club = false, room = { id: 7 }, effects = [] } = {}) {
  const said = [];
  const game = { room, me: { x: 3, y: 4 }, say: (text) => said.push(text), engine: { sessionDataManager: { hasClub: club, hasVip: club } } };
  const loaded = load(["choreography/here.js", "choreography/steps.js"], { game });
  const inventory = { chosen: [], off: 0, getActivatedAvatarEffects: () => effects.map((type) => ({ type })), setEffectSelected: (type) => inventory.chosen.push(type), deselectAllEffects: () => inventory.off++ };
  loaded.wraps.get("RoomDesktop.updateColor").call({ inventory }, () => {});
  const keys = [];
  loaded.ext.listen = (target, type, fn) => keys.push(fn);
  loaded.run("choreography/player.js");
  const press = (key) => keys.forEach((fn) => fn({ key }));
  return { ...loaded, said, game, bag: inventory, press, ...loaded.ext.parts };
}
const show = (...steps) => ({ id: "a", key: "F2", repeat: false, steps });
const step = (type, value) => ({ type, value, wait: 1 });
// The pause between messages is real time, so the clock jumps ahead.
const hurry = (context) => {
  let now = 0;
  context.Date = { now: () => (now += 7000) };
};

test("only what you may do becomes a step, and a line is never a command", () => {
  const { stepOf } = choreography();
  assert.deepEqual(plain(stepOf("say", "  Hello   all ", 2)), { type: "say", wait: 4, value: "Hello all" });
  assert.equal(stepOf("say", ":pickall", 4), null);
  assert.equal(stepOf("say", " _b", 4), null);
  assert.equal(stepOf("say", "   ", 4), null);
  assert.equal(stepOf("dance", 2, 2), null);
  assert.equal(stepOf("act", 2, 2), null);
  assert.equal(stepOf("walk", 1, 2), null);
  assert.equal(stepOf("effect", 4, 2), null);
  assert.equal(stepOf("dance", 1, 0).wait, 2);
  assert.ok(choreography({ club: true }).stepOf("dance", 2, 2));
});

test("a show sends what each step says, and leaves out what is not yours", async () => {
  const world = choreography({ effects: [4] });
  hurry(world.context);
  await world.play(show(step("act", 1), step("turn", 2), step("dance", 3), step("effect", 9), step("effect", 4), step("say", "Hi")));
  await settle(50);
  assert.deepEqual(plain(world.sent), [["AvatarExpression", 1], ["LookTo", 4, 4]]);
  assert.deepEqual(world.said, ["Hi"]);
  assert.deepEqual(world.bag.chosen, [4]);
  assert.equal(world.playing.note, "Done, 2 left out");
});

test("any key stops the show and the dancing it began", async () => {
  const world = choreography();
  world.shows.push(show(step("dance", 1), step("act", 1)));
  world.press("F2");
  world.press("a");
  await settle(30);
  assert.deepEqual(plain(world.sent), [["Dance", 1], ["Dance", 0]]);
  assert.equal(world.playing.note, "You typed");
  assert.equal(world.playing.id, "");
});

test("leaving the room stops the show and sends nothing more", async () => {
  const world = choreography();
  world.play(show(step("dance", 1), step("act", 1)));
  world.fire("out", "OpenFlatConnection");
  await settle(30);
  assert.deepEqual(plain(world.sent), [["Dance", 1]]);
  assert.equal(world.playing.note, "You left the room");
});

test("typing in the chat stops it, its own lines do not", async () => {
  const world = choreography();
  hurry(world.context);
  world.game.say = (text) => world.fire("out", "Chat", { values: { text } });
  await world.play(show(step("say", "Hi"), step("act", 1)));
  await settle(30);
  assert.equal(world.playing.note, "Done");
  const again = world.play({ ...show(step("dance", 1), step("act", 1)), repeat: true });
  world.fire("out", "StartTyping");
  await again;
  assert.equal(world.playing.note, "You typed");
});
