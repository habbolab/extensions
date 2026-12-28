const ext = oc.extension();
const { xml, INK, data, story, saved, progressOf, keepProgress, resetProgress, advance, opening, answersOf, answer, stepOf, isDone, started, npcs, heard, options, chosen, act, many, characters, quests, roomName, roomId } = ext.parts;
const { about, card, label, table, action, CARD } = xml;

// Who you are talking to, and which of their lines.
const talk = ext.state({ who: 0, line: 0 });
const TALK = CARD + 8;
const ANSWERS = [0, 1, 2, 3];

const speaker = () => characters().find((each) => each.id === talk.who);
const spoken = () => speaker()?.lines.find((line) => line.id === talk.line);
const leave = () => Object.assign(talk, { who: 0, line: 0 });

const report = (done) => done.forEach((quest) => ext.ui.toast(`Quest done: ${quest.name}`));
// Something happened in the room that a quest may be waiting for.
function happened(event) {
  if (!options.on || !story()) return;
  const { done, changed } = advance(story(), progressOf(), event);
  if (changed) keepProgress();
  report(done);
}
function say(character, line) {
  Object.assign(talk, { who: character.id, line: line?.id ?? 0 });
  if (line) npcs.talking(character.id, line.text);
}
function speak(id) {
  const character = characters().find((each) => each.id === id);
  if (!character) return;
  happened({ type: "talk", who: id });
  say(character, opening(character, progressOf()));
}
function reply(picked) {
  const character = speaker();
  if (!character) return;
  const before = Object.keys(progressOf().quests).length;
  const { line, done } = answer(story(), progressOf(), character, picked);
  keepProgress();
  if (Object.keys(progressOf().quests).length > before) ext.ui.toast("New quest in your log");
  report(done);
  if (line) say(character, line);
  else leave();
}

heard.furni = ext.guard((item) => happened({ type: "furni", furni: item.className }), "finding a furni");
ext.setInterval(() => {
  const me = ext.game.me;
  if (me?.x != null) happened({ type: "tile", x: Math.round(me.x), y: Math.round(me.y) });
}, 400);

const stage = {
  xml: (w, h) => {
    // What is said gets less room in a small window, so that every answer stays in sight.
    const say = Math.min(80, h - TALK - 8 - ANSWERS.length * 34 + 6);
    return about(0, 0, w, "talker", "avatar") +
      card(0, TALK, w, say, "say_card", label(12, 8, w - 26, say - 12, "", "say", { wrap: true })) +
      ANSWERS.map((at) => action(0, TALK + say + 8 + at * 34, w, `answer_${at}`, "", "", 28)).join("") +
      table(0, TALK, w, h - TALK, "people");
  },
  setUp(view) {
    view.table("people", [
      ["Story character", (each) => each.name, 0.7],
      ["Tile", (each) => `${each.x}, ${each.y}`, 0.3],
    ], (each) => each.id, (each) => {
      options.on = true;
      speak(each.id);
    });
    for (const at of ANSWERS) view.onClick(`answer_${at}`, act(() => this.answers[at] && reply(this.answers[at])));
  },
  draw(view) {
    const character = speaker();
    const line = spoken();
    this.answers = character ? answersOf(line, progressOf()) : [];
    view.show("say_card", Boolean(character));
    view.show("people_well", !character);
    for (const at of ANSWERS) {
      view.show(`answer_${at}`, at < this.answers.length);
      view.write(`answer_${at}`, this.answers[at]?.text ?? "", view.w - 24);
    }
    if (character) {
      view.write("say", line?.text || "...");
      view.card("talker", {
        figure: character.figure,
        title: character.name,
        from: "Story character",
        status: story().title,
        tone: INK.grey,
        buttons: [[this.answers.length ? "Leave" : "Bye", leave]],
      });
      return;
    }
    const people = characters();
    view.tables.people.show([...people]);
    const buttons = story() ? [[options.on ? "Hide" : "Show", () => (options.on = !options.on)]] : [["New story", () => view.go("cast")], ["Open file", () => ext.parts.openFile()]];
    view.card("talker", {
      figure: people[0]?.figure,
      title: story()?.title || (roomId() ? (story() ? roomName() : "No story here") : "Not in a room"),
      from: story() ? `${many(people.length, "character")}, ${many(quests().length, "quest")}` : "",
      status: story() ? (options.on ? "Shown on your screen only" : "Hidden") : "",
      tone: options.on ? INK.green : INK.grey,
      buttons: roomId() ? buttons : [],
    });
  },
};

const describe = (step) =>
  !step ? ""
  : step.text ? step.text
  : step.type === "tile" ? `Go to tile ${step.x}, ${step.y}`
  : step.type === "talk" ? `Talk to ${characters().find((each) => each.id === step.who)?.name ?? "nobody"}`
  : step.type === "furni" ? `Find the ${step.label}`
  : `Wait for ${step.flag || "nothing"}`;

const log = {
  xml: (w, h) => about(0, 0, w, "logged", "none") + table(0, CARD + 8, w, h - CARD - 8, "log"),
  setUp(view) {
    view.table("log", [
      ["Quest", (each) => each.name, 0.36],
      ["State", (each) => (isDone(progressOf(), each) ? "Done" : "Busy"), 0.12],
      ["Next", (each) => describe(stepOf(progressOf(), each)), 0.52],
    ], (each) => each.id, (each) => (chosen.quest = each.id));
  },
  draw(view) {
    const progress = progressOf();
    const known = quests().filter((each) => started(progress, each));
    const picked = known.find((each) => each.id === chosen.quest) ?? known.find((each) => !isDone(progress, each)) ?? known[0];
    view.tables.log.show(known, picked);
    const restart = story() && (known.length || progress.flags.length) && ["Start over", act(async () => {
      const room = roomId();
      if ((await ext.ui.confirm("Forget all quests and flags of this story?", { yes: "Start over" })) && room === roomId()) {
        resetProgress();
        leave();
      }
    })];
    const at = picked ? progress.quests[picked.id] : 0;
    view.card("logged", {
      title: picked?.name ?? "No quests yet",
      from: picked ? (isDone(progress, picked) ? many(picked.steps.length, "step") : `Step ${at + 1} of ${picked.steps.length}`) : "",
      status: picked ? (isDone(progress, picked) ? "Done" : describe(stepOf(progress, picked))) : "",
      tone: picked && isDone(progress, picked) ? INK.green : INK.grey,
      buttons: restart ? [restart] : [],
    });
  },
};

ext.own(data.watch(() => talk.who && !speaker() && leave()));

ext.parts = { ...ext.parts, talk, speak, leave, describe, playPages: { story: stage, log } };
