import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const start = () => {
  const loaded = load(["rpg-room/here.js", "rpg-room/story.js", "rpg-room/play.js", "rpg-room/store.js", "rpg-room/panel.js"], { game: { room: { id: 1 } } });
  return { ...loaded, parts: loaded.ext.parts };
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const look = { figure: "hd-180-1.ch-210-66", gender: "M" };
const at = { x: 3, y: 4, dir: 2 };
const answer = (more = {}) => ({ text: "Yes", to: 0, if: "", set: "", quest: 0, ...more });
const story = (more = {}) => ({
  format: "room-story",
  version: 1,
  title: "The lost chair",
  characters: [{ id: 1, name: "Pompon", ...look, ...at, lines: [{ id: 1, text: "Hi", if: "", answers: [answer({ quest: 1, set: "asked" })] }, { id: 2, text: "Done", if: "found", answers: [] }] }],
  quests: [{ id: 1, name: "Find it", gives: "found", steps: [{ type: "talk", text: "", who: 1 }, { type: "furni", text: "", furni: "chair_plasto*3", label: "Chair" }, { type: "tile", text: "", x: 5, y: 8 }] }],
  ...more,
});

test("a name that looks like staff is refused", () => {
  const { parts } = start();
  for (const name of ["MOD-Frank", "mod", "Habbo Staff", "Adrnin", "M0derator", "4dmin", "Offìcial", "s t a f f", "Hotel Team", ""]) assert.throws(() => parts.checkName(name), name);
  for (const name of ["Pompon", "Vlechtje", "Modesta", "O'Neil", "Noor 2"]) assert.equal(parts.checkName(name), name);
  assert.throws(() => parts.checkName("x".repeat(21)));
});

test("a story file is read only when all of it is right", () => {
  const { parts } = start();
  assert.deepEqual(plain(parts.readStory(JSON.stringify(story()))), story());
  const spoil = (change) => {
    const next = story();
    change(next, next.characters[0], next.characters[0].lines[0]);
    assert.throws(() => parts.readStory(JSON.stringify(next)), change.toString());
  };
  spoil((s) => (s.extra = 1));
  spoil((s) => (s.version = 2));
  spoil((s) => (s.title = "${room.title}"));
  spoil((s, who) => (who.name = "Staff"));
  spoil((s, who) => (who.figure = "<x>"));
  spoil((s, who) => (who.x = -1));
  spoil((s, who) => (who.dir = 8));
  spoil((s, who) => s.characters.push({ ...who }));
  spoil((s, who, line) => (line.text = "%name%"));
  spoil((s, who, line) => (line.text = "a\u202eb"));
  spoil((s, who, line) => (line.answers[0].to = 9));
  spoil((s, who, line) => (line.answers[0].quest = 9));
  spoil((s) => (s.quests[0].steps[0].who = 9));
  spoil((s) => (s.quests[0].steps[0].type = "toString"));
  spoil((s) => (s.quests[0].steps[2].furni = "x"));
  assert.throws(() => parts.readStory("{"));
  assert.throws(() => parts.readStory('{"__proto__":{}}'));
  assert.throws(() => parts.readStory(" ".repeat(parts.MAX.bytes + 1)));
});

test("the fullest story of the editor can be opened again", () => {
  const { parts } = start();
  const { MAX } = parts;
  const many = (count, make) => Array.from({ length: count }, (_, index) => make(index + 1));
  const answers = () => many(MAX.answers, () => answer({ text: '"'.repeat(MAX.answer) }));
  const lines = () => many(MAX.lines, (id) => ({ id, text: '"'.repeat(MAX.say), if: "", answers: answers() }));
  const full = story({ characters: many(MAX.characters, (id) => ({ id, name: "W".repeat(MAX.name), ...look, ...at, lines: lines() })), quests: [] });
  assert.equal(parts.readStory(JSON.stringify(full, null, 1)).characters.length, MAX.characters);
});

test("a quest goes one step for one thing that happens, and gives its flag at the end", () => {
  const { parts } = start();
  const made = parts.checkStory(story());
  const progress = parts.fresh();
  const [character] = made.characters;
  parts.answer(made, progress, character, character.lines[0].answers[0]);
  assert.deepEqual(plain(progress), { flags: ["asked"], quests: { 1: 0 } });
  parts.advance(made, progress, { type: "tile", x: 5, y: 8 });
  assert.equal(progress.quests[1], 0);
  parts.advance(made, progress, { type: "talk", who: 1 });
  parts.advance(made, progress, { type: "furni", furni: "chair_plasto*3" });
  const { done } = parts.advance(made, progress, { type: "tile", x: 5, y: 8 });
  assert.equal(done.length, 1);
  assert.equal(parts.opening(character, progress).text, "Done");
  assert.equal(parts.advance(made, progress, { type: "tile", x: 5, y: 8 }).changed, false);
});

test("the editor only makes stories that can be saved", () => {
  const { parts } = start();
  const who = parts.addCharacter("Noor", look, at);
  const [character] = parts.story().characters;
  const line = parts.addLine(character);
  parts.addAnswer(character.lines[0]);
  character.lines[0].answers[0].to = line;
  const quest = parts.addQuest("");
  character.lines[0].answers[0].quest = quest;
  const [made] = parts.story().quests;
  parts.addStep(made);
  made.steps[0] = { type: "talk", text: "", who };
  parts.removeLine(character, line);
  parts.removeQuest(quest);
  assert.doesNotThrow(() => parts.checkStory(parts.story()));
  parts.addQuest("Again");
  parts.removeCharacter(who);
  assert.doesNotThrow(() => parts.checkStory(parts.story()));
  for (const words of ["100% ${x}", "%%name%", "$${{x", "a\u0000b", "$\u0001{y}"]) {
    const next = story({ title: parts.clean(words, parts.MAX.title) });
    assert.doesNotThrow(() => parts.checkStory(next), words);
  }
});

test("a number that is taken is not given again", () => {
  const { parts } = start();
  const quests = [{ id: parts.MAX.id, name: "Last", gives: "", steps: [] }, { id: 1, name: "First", gives: "", steps: [] }];
  parts.put(parts.checkStory(story({ characters: [], quests })));
  assert.equal(parts.addQuest("Next"), 2);
});
