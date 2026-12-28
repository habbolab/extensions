const ext = oc.extension();
const { MAX, checkName, fresh, roomId, roomName } = ext.parts;

// A story per room, and how far you are in it. Kept in this browser.
const stories = ext.storage.get("stories", {});
const progress = ext.storage.get("progress", {});
const data = ext.state({ version: 0, opened: 0 });
const changed = () => data.version++;

const saved = () => stories[roomId()];
const story = () => saved()?.story;
const progressOf = () => (progress[roomId()] ??= fresh());
const keep = () => ext.storage.set("stories", stories);
const keepProgress = () => {
  ext.storage.set("progress", progress);
  changed();
};
const resetProgress = () => {
  delete progress[roomId()];
  keepProgress();
};

const empty = () => ({ format: "room-story", version: 1, title: "", characters: [], quests: [] });
const write = (next) => {
  if (!roomId()) throw new Error("Go into a room first");
  stories[roomId()] = { room: roomName(), story: next };
  keep();
  changed();
};
// A story from a file takes the place of the one of this room.
function put(next) {
  data.opened++;
  write(next);
}
// Changes the story of this room, which is made when there is none.
function edit(run) {
  const next = story() ?? empty();
  const result = run(next);
  write(next);
  return result;
}
const drop = () => {
  delete stories[roomId()];
  keep();
  resetProgress();
};

const nextId = (items) => {
  let id = Math.max(0, ...items.map((each) => each.id)) + 1;
  if (id > MAX.id) for (id = 1; items.some((each) => each.id === id); id++);
  return id;
};
const room = (items, max, what) => {
  if (items.length >= max) throw new Error(`No more than ${max} ${what}`);
};

const addCharacter = (name, look, at) => edit((next) => {
  room(next.characters, MAX.characters, "characters");
  const character = { id: nextId(next.characters), name: checkName(name), ...look, x: at.x, y: at.y, dir: at.dir, lines: [{ id: 1, text: "Hello!", if: "", answers: [] }] };
  next.characters.push(character);
  return character.id;
});
const removeCharacter = (id) => edit((next) => {
  next.characters = next.characters.filter((each) => each.id !== id);
  for (const quest of next.quests) quest.steps = quest.steps.filter((step) => step.type !== "talk" || step.who !== id);
});
const addLine = (character) => edit(() => {
  room(character.lines, MAX.lines, "lines");
  const line = { id: nextId(character.lines), text: "", if: "", answers: [] };
  character.lines.push(line);
  return line.id;
});
const removeLine = (character, id) => edit(() => {
  character.lines = character.lines.filter((line) => line.id !== id);
  for (const answer of character.lines.flatMap((line) => line.answers)) if (answer.to === id) answer.to = 0;
});
const addAnswer = (line) => edit(() => {
  room(line.answers, MAX.answers, "answers");
  return line.answers.push({ text: "", to: 0, if: "", set: "", quest: 0 }) - 1;
});
const addQuest = (name) => edit((next) => {
  room(next.quests, MAX.quests, "quests");
  const quest = { id: nextId(next.quests), name: name.trim() || `Quest ${next.quests.length + 1}`, gives: "", steps: [] };
  next.quests.push(quest);
  return quest.id;
});
const removeQuest = (id) => edit((next) => {
  next.quests = next.quests.filter((quest) => quest.id !== id);
  for (const answer of next.characters.flatMap((each) => each.lines).flatMap((line) => line.answers)) if (answer.quest === id) answer.quest = 0;
});
const addStep = (quest) => edit(() => {
  room(quest.steps, MAX.steps, "steps");
  return quest.steps.push({ type: "flag", text: "", flag: "" }) - 1;
});

ext.parts = { ...ext.parts, data, stories, saved, story, progressOf, keepProgress, resetProgress, put, edit, drop, addCharacter, removeCharacter, addLine, removeLine, addAnswer, addQuest, removeQuest, addStep };
