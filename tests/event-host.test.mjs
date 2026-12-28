import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const start = () => {
  const said = [];
  const room = { id: 9, users: [] };
  const loaded = load(["event-host/here.js", "event-host/sheet.js", "event-host/host.js"], { game: { room, me: { id: 1 }, say: (line) => said.push(line) } });
  return { ...loaded, parts: loaded.ext.parts, said, room };
};
const player = (id, name = `P${id}`) => ({ id, name, figure: "", kind: "user" });

test("the turn goes down the queue, also when somebody is taken out", () => {
  const { parts } = start();
  [2, 3, 4].forEach((id) => parts.add(player(id)));
  assert.equal(parts.add(player(2)), false);
  parts.next(1000);
  parts.next(1000);
  assert.equal(parts.data.turn, 3);
  parts.remove(3);
  parts.next(1000);
  assert.equal(parts.data.turn, 4);
  parts.next(1000);
  assert.equal(parts.data.turn, 2);
  parts.remove(2);
  parts.next(1000);
  assert.equal(parts.data.turn, 4);
});

test("a turn ends on time and says nothing by itself", () => {
  const { parts, toasts, said } = start();
  parts.add(player(2));
  parts.data.seconds = 30;
  parts.next(1000);
  parts.tick(30_999);
  assert.equal(parts.live.over, false);
  parts.tick(31_000);
  assert.deepEqual(plain([parts.live.over, parts.live.ends, toasts, said]), [true, 0, ["Time is up for P2"], []]);
});

test("only the word joins, only while the queue is open", () => {
  const { parts } = start();
  const say = (id, text, kind = "user") => parts.heard({ user: { ...player(id), kind }, text });
  say(2, "play");
  parts.live.open = true;
  say(1, "play");
  say(3, "can I play?");
  say(4, " PLAY ");
  say(5, "play", "bot");
  assert.deepEqual(plain(parts.data.players.map(({ id }) => id)), [4]);
});

test("one call says one line, filled in and not too long", () => {
  const { parts, said, toasts } = start();
  parts.say("{name}, go");
  parts.add(player(2, "Noor"));
  parts.next();
  parts.point(2, 2);
  parts.say("{name} has {score}, say {word}");
  parts.say("x".repeat(150));
  assert.deepEqual(plain([said[0], said[1].length, toasts]), ["Noor has 2, say play", 100, ["Nobody is up"]]);
});

test("winners and prizes are kept and written as CSV that a spreadsheet does not run", () => {
  const { parts } = start();
  parts.add(player(2, "=cmd"));
  parts.win(2);
  parts.win(2);
  assert.equal(parts.winsOf(2), 2);
  assert.equal(parts.givePrize(" ", "lamp"), false);
  assert.equal(parts.givePrize("Noor", 'a "big" lamp'), true);
  assert.match(parts.winnersCsv(), /"'=cmd",0,2,"Room 9"/);
  assert.match(parts.prizesCsv(), /"Noor","a ""big"" lamp","Room 9"/);
  parts.forget("winners", parts.data.winners[0].key);
  assert.equal(parts.data.winners.length, 1);
});

test("a name can not turn a line into a command, and is said as it is", () => {
  const { parts, said } = start();
  parts.say("{name} wins, well played!", player(2, ":kick"));
  parts.say("{name} wins", player(3, "Mo$$"));
  parts.say(":sit", player(2));
  assert.deepEqual(plain(said), ["Mo$$ wins", ":sit"]);
});
