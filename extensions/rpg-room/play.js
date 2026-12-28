const ext = oc.extension();

// How far somebody is in a story: { flags: ["met noor"], quests: { id: steps done } }
const fresh = () => ({ flags: [], quests: {} });
const holds = (progress, when) => !when || (when.startsWith("!") ? !progress.flags.includes(when.slice(1)) : progress.flags.includes(when));
const give = (progress, flag) => flag && !progress.flags.includes(flag) && progress.flags.push(flag);
const started = (progress, quest) => Object.hasOwn(progress.quests, quest.id);
const isDone = (progress, quest) => started(progress, quest) && progress.quests[quest.id] >= quest.steps.length;
const stepOf = (progress, quest) => (started(progress, quest) ? quest.steps[progress.quests[quest.id]] : undefined);

const matches = (step, event, progress) =>
  step.type === "flag" ? progress.flags.includes(step.flag)
  : step.type !== event?.type ? false
  : step.type === "tile" ? step.x === event.x && step.y === event.y
  : step.type === "talk" ? step.who === event.who
  : step.furni === event.furni;

// Something happened: a tile reached, somebody talked to, a furni clicked, or nothing but a new flag.
// One thing is one step of a quest. Returns the quests that are done now, and whether anything changed.
function advance(story, progress, event) {
  const done = [];
  let changed = false;
  const used = new Set();
  for (let again = true; again; ) {
    again = false;
    for (const quest of story.quests) {
      if (!started(progress, quest)) continue;
      const step = stepOf(progress, quest);
      if (step) {
        if (!matches(step, step.type === "flag" || !used.has(quest.id) ? event : null, progress)) continue;
        if (step.type !== "flag") used.add(quest.id);
        progress.quests[quest.id]++;
        changed = again = true;
      }
      if (isDone(progress, quest) && step) {
        give(progress, quest.gives);
        done.push(quest);
      }
    }
  }
  return { done, changed };
}

// The line a character starts with: the last with a condition that holds, or else the first without one.
const opening = (character, progress) =>
  character.lines.findLast((line) => line.if && holds(progress, line.if)) ?? character.lines.find((line) => !line.if);
const answersOf = (line, progress) => line?.answers.filter((answer) => answer.text && holds(progress, answer.if)) ?? [];

// Takes an answer. Returns the line it leads to, if any, and the quests that are done by it.
function answer(story, progress, character, picked) {
  give(progress, picked.set);
  const quest = story.quests.find((each) => each.id === picked.quest);
  if (quest && !started(progress, quest)) progress.quests[quest.id] = 0;
  const { done } = advance(story, progress);
  if (quest && !quest.steps.length) give(progress, quest.gives);
  return { line: character.lines.find((line) => line.id === picked.to), done };
}

ext.parts = { ...ext.parts, fresh, holds, started, isDone, stepOf, advance, opening, answersOf, answer };
