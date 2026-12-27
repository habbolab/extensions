import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const board = (id, type, clear, rows) => {
  const values = { furniture_data_format: 6, furniture_highscore_score_type: type, furniture_highscore_clear_type: clear, furniture_highscore_data_entry_count: rows.length };
  rows.forEach(([score, ...names], at) => Object.assign(values, { [`furniture_highscore_data_entry_base_score_${at}`]: score, [`furniture_highscore_data_entry_base_users_${at}`]: names }));
  return { getId: () => id, getModel: () => ({ getNumber: (name) => values[name], getStringArray: (name) => values[name] }) };
};
const start = (objects = []) => {
  const item = (id) => ({ id, name: `Board ${id}`, className: "highscore_classic", x: 1, y: 2 });
  const room = { id: 9, furni: [item(1)], wallItems: [], users: [{ id: 1, name: "Muts" }], item };
  const loaded = load(["room-export/here.js", "room-export/lists.js"], { game: { room, engine: { getRoomObjects: () => [{ getId: () => 99, getModel: () => ({ getNumber: () => 0 }) }, ...objects] } } });
  return { ...loaded, parts: loaded.ext.parts };
};
const snapshot = { descriptors: [{ overlayInstanceId: 5, title: "Race", choices: [{ variableId: "77", displayName: "points" }, { variableId: "78", displayName: "laps" }], defaultVariableId: "77" }] };
const row = (rank, username, rawValue, more = {}) => ({ rank, username, rawValue, levelAvailable: false, textConnectionAvailable: false, ...more });
const chunk = (chunkIndex, rows, selectedVariableId = "77") => ({ overlayInstanceId: 5, selectedVariableId, chunkIndex, totalCount: 120, rows });

test("score boards are read from the furni, with teams and times", () => {
  const { parts } = start([board(1, 2, 1, [[140, "Muts", "Noor"], [95, "Pompon"]]), board(2, 3, 0, [[61, "Noor"], [4000, "Muts"]])]);
  const [classic, fastest] = parts.scoreBoards();
  assert.equal(classic.kind, "Classic, Daily");
  assert.deepEqual(plain(classic.rows[0]), { place: 1, names: ["Muts", "Noor"], score: 140, shown: "140", more: "" });
  assert.deepEqual(plain(fastest.rows.map(({ shown }) => shown)), ["01:01", "01:06:40"]);
});

test("leaderboards made with wired come in parts, for one variable at a time", () => {
  const { parts, fire } = start();
  fire("in", "VariableLeaderboardSnapshot", { values: snapshot });
  fire("in", "VariableLeaderboardChunkUpdate", { values: chunk(1, [row(51, "Noor", "3")]) });
  fire("in", "VariableLeaderboardChunkUpdate", { values: chunk(0, [row(1, "Muts", "980", { levelAvailable: true, level: "9", textConnectionAvailable: true, textConnection: "gold" })]) });
  let [race] = parts.scoreBoards();
  assert.deepEqual(plain([race.name, race.kind, race.total, race.rows.map(({ place }) => place), race.rows[0].more]), ["Race", "points", 120, [1, 51], "Level 9, gold"]);
  fire("in", "VariableLeaderboardChunkUpdate", { values: chunk(0, [row(1, "Pompon", "12")], "78") });
  [race] = parts.scoreBoards();
  assert.deepEqual(plain([race.kind, race.rows.map(({ names }) => names[0])]), ["laps", ["Pompon"]]);
  fire("in", "RoomReady");
  assert.equal(parts.scoreBoards().length, 0);
});

test("a spreadsheet gets text as text and numbers as numbers", () => {
  const { parts } = start();
  const users = [{ name: "Muts", kind: "user", id: 1, motto: '=1+1 "x", y', x: 1.004, y: 2, z: -0.5 }, { name: "-5", motto: "two\nlines" }];
  const [, first] = parts.CSV.users(users).split("\n");
  assert.equal(first, '"Muts","user",1,"\'=1+1 ""x"", y","","","",1,2,-0.5');
  assert.match(parts.CSV.users(users), /"-5".*"two\nlines"/s);
  const race = { name: "Race", kind: "points", rows: [{ place: 1, names: ["Muts", "Noor"], score: "-12", more: "" }] };
  assert.equal(parts.CSV.scores(race.rows, race).split("\n")[1], '"Race","points",1,"Muts, Noor","-12",""');
});

test("JSON keeps what it always had, and adds the name and the scores", () => {
  const { parts, fire, ext } = start([board(1, 2, 0, [[7, "Muts"]])]);
  fire("in", "GetGuestRoomResult", { values: { data: { flatId: 9, roomName: "Neon Arcade" } } });
  const all = JSON.parse(parts.json());
  assert.deepEqual(Object.keys(all), ["room", "name", "furni", "wallItems", "users", "scores"]);
  assert.equal(all.name, "Neon Arcade");
  assert.deepEqual(all.scores, [{ name: "Board 1", kind: "Classic, All time", furni: 1, total: 1, entries: [{ place: 1, names: ["Muts"], score: 7 }] }]);
  ext.game.room = null;
  assert.equal(parts.json(), "null");
});
