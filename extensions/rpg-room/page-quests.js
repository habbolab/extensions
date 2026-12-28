const ext = oc.extension();
const { xml, INK, MAX, edit, addQuest, removeQuest, addStep, put, drop, story, stories, readStory, checkStory, resetProgress, chosen, act, many, clean, cleanFlag, characters, quests, quest, fill, typing, choose, picking, stopPicking, describe, leave, roomId, roomName } = ext.parts;
const { about, field, table, action, menu, CARD } = xml;

const ROW = CARD + 8;
// The launcher has no place to save a file to.
const SAVES = !globalThis.openclientLaunch;

const tasks = {
  xml: (w, h) =>
    about(0, 0, w, "task", "none") +
    field(0, ROW, w - 236, "qname", "Name of a quest") + action(w - 228, ROW, 110, "add_quest", "Add", "green", 28) + action(w - 110, ROW, 110, "rename_quest", "Rename", "", 28) +
    table(0, ROW + 36, w, h - ROW - 68, "quests") + field(0, h - 26, w, "gives", "Gives flag"),
  setUp(view) {
    view.table("quests", [
      ["Quest", (each) => each.name, 0.55],
      ["Steps", (each) => each.steps.length, 0.15],
      ["Gives", (each) => each.gives, 0.3],
    ], (each) => each.id, (each) => Object.assign(chosen, { quest: each.id, step: 0 }));
    view.typed("qname");
    view.find("qname").maxChars = MAX.title;
    view.onClick("add_quest", act(() => (chosen.quest = addQuest(clean(view.valueOf("qname"), MAX.title)))));
    view.onClick("rename_quest", act(() => {
      const item = quest();
      const name = clean(view.valueOf("qname"), MAX.title).trim();
      if (item && name) edit(() => (item.name = name));
    }));
    typing(view, "gives", quest, (item, words) => edit(() => (item.gives = cleanFlag(words))));
    view.find("gives").maxChars = MAX.flag;
  },
  draw(view) {
    const item = quest();
    view.tables.quests.show([...quests()], item);
    fill(view, "qname", `${roomId()} ${item?.id}`, item?.name ?? "");
    fill(view, "gives", `${roomId()} ${item?.id}`, item?.gives ?? "");
    view.show("rename_quest", Boolean(item));
    view.card("task", !item ? { title: "No quests yet" } : {
      title: item.name,
      from: many(item.steps.length, "step"),
      status: item.gives ? `Gives ${item.gives}` : "",
      tone: INK.grey,
      buttons: [
        ["Steps", () => {
          chosen.step = 0;
          view.go("steps");
        }],
        ["Delete", act(async () => {
          const room = roomId();
          if ((await ext.ui.confirm(`Delete the quest ${item.name}?`, { yes: "Delete" })) && room === roomId()) removeQuest(item.id);
        })],
      ],
    });
  },
};

const KINDS = [["tile", "Go to a tile"], ["talk", "Talk to someone"], ["furni", "Find a furni"], ["flag", "Have a flag"]];
const stepOf = () => quest()?.steps[chosen.step] ?? quest()?.steps[0];
const change = (step, next) => {
  const item = quest();
  const at = item.steps.indexOf(step);
  if (at >= 0) edit(() => (item.steps[at] = next));
};
const pickTile = (step) => choose("tile", ({ x, y }) => change(step, { type: "tile", text: step.text, x, y }));
const pickFurni = (step) => choose("furni", (item) => change(step, { type: "furni", text: step.text, furni: item.className, label: clean(item.name || item.className, MAX.answer) }));

const steps = {
  xml: (w, h) => {
    const half = Math.floor((w - 8) / 2);
    return about(0, 0, w, "step", "none") + table(0, ROW, w, h - ROW - 66, "steps") +
      menu(0, h - 58, half, "kind") + menu(half + 8, h - 58, w - half - 8, "talk_to") + action(half + 8, h - 60, w - half - 8, "pick_it", "", "", 28) + field(half + 8, h - 58, w - half - 8, "flag_name", "Flag") +
      field(0, h - 26, w, "step_text", "Text in the log");
  },
  setUp(view) {
    view.table("steps", [
      ["Nr", (row) => row.at + 1, 0.07],
      ["Step", (row) => describe({ ...row.step, text: "" }), 0.43],
      ["Text in the log", (row) => row.step.text, 0.5],
    ], (row) => row.at, (row) => (chosen.step = row.at));
    view.menu("kind", KINDS, {
      get: () => stepOf()?.type ?? "tile",
      set: (type) => {
        const step = stepOf();
        if (!step) return;
        if (type === "flag") change(step, { type, text: step.text, flag: "" });
        else if (type === "talk" && characters().length) change(step, { type, text: step.text, who: characters()[0].id });
        else if (type === "talk") ext.ui.toast("Add a character first");
        else act(() => (type === "tile" ? pickTile : pickFurni)(step))();
        view.render();
      },
    });
    view.menu("talk_to", () => characters().map((each) => [each.id, each.name]), {
      get: () => stepOf()?.who,
      set: (id) => change(stepOf(), { type: "talk", text: stepOf().text, who: id }),
    });
    view.onClick("pick_it", act(() => (stepOf().type === "tile" ? pickTile : pickFurni)(stepOf())));
    typing(view, "flag_name", () => (stepOf()?.type === "flag" ? stepOf() : null), (step, words) => edit(() => (step.flag = cleanFlag(words))));
    typing(view, "step_text", stepOf, (step, words) => edit(() => (step.text = clean(words, MAX.answer))));
    view.find("flag_name").maxChars = MAX.flag;
    view.find("step_text").maxChars = MAX.answer;
  },
  draw(view) {
    const item = quest();
    const step = stepOf();
    const at = item?.steps.indexOf(step) ?? -1;
    const rows = (item?.steps ?? []).map((each, index) => ({ at: index, step: each }));
    view.tables.steps.show(rows, rows[at]);
    const key = `${roomId()} ${item?.id} ${at} ${item?.steps.length} ${step?.type}`;
    fill(view, "flag_name", key, step?.flag ?? "");
    fill(view, "step_text", key, step?.text ?? "");
    view.show("talk_to", step?.type === "talk");
    view.show("pick_it", step?.type === "tile" || step?.type === "furni");
    view.write("pick_it", step?.type === "tile" ? "Pick another tile" : "Pick another furni");
    view.find("flag_name").parent.visible = step?.type === "flag";
    view.card("step", !item ? { title: "No quest picked", buttons: [["Back", () => view.go("quests")]] } : {
      title: item.name,
      from: step ? `Step ${at + 1} of ${item.steps.length}` : "No steps",
      status: picking() || (step ? describe({ ...step, text: "" }) : ""),
      tone: picking() ? INK.green : INK.grey,
      buttons: picking() ? [["Stop", stopPicking]] : [
        ["Back", () => view.go("quests")],
        item.steps.length < MAX.steps && ["Add step", act(() => (chosen.step = addStep(item)))],
        step && ["Delete", () => {
          chosen.step = 0;
          edit(() => item.steps.splice(at, 1));
        }],
      ].filter(Boolean),
    });
  },
};

async function load(file) {
  const room = roomId();
  if (!room) throw new Error("Go into a room first");
  if (file.size > MAX.bytes) throw new Error("That file is too big");
  const next = readStory(await file.text());
  const old = story();
  if (old && !(await ext.ui.confirm(`Replace the story of this room, with ${many(old.characters.length, "character")}?`, { yes: "Replace" }))) return;
  if (room !== roomId()) return;
  leave();
  resetProgress();
  put(next);
  ext.ui.toast(`Opened ${many(next.characters.length, "character")}`);
}
function openFile() {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json" });
  input.addEventListener("change", () => input.files[0] && act(() => load(input.files[0]))());
  input.click();
}

async function save() {
  const text = JSON.stringify(checkStory(story()), null, 1);
  if (!SAVES) {
    await navigator.clipboard.writeText(text);
    return ext.ui.toast("Copied");
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = `${(story().title || roomName()).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "story"}.json`;
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

const file = {
  xml: (w, h) => about(0, 0, w, "file", "none") + field(0, ROW, w, "title", "Title of the story") + table(0, ROW + 32, w, h - ROW - 32, "stories"),
  setUp(view) {
    view.table("stories", [
      ["Story", (row) => row.story.title || "No title", 0.4],
      ["Room", (row) => row.room, 0.42],
      ["Characters", (row) => row.story.characters.length, 0.18],
    ], (row) => row.id);
    typing(view, "title", () => roomId(), (_, words) => (words || story()) && edit((next) => (next.title = clean(words, MAX.title))));
    view.find("title").maxChars = MAX.title;
  },
  draw(view) {
    const current = story();
    view.tables.stories.show(Object.entries(stories).map(([id, each]) => ({ id, ...each })));
    fill(view, "title", `${roomId()}`, current?.title ?? "");
    view.card("file", {
      title: current ? current.title || roomName() : roomId() ? "No story here" : "Not in a room",
      from: current ? `${many(current.characters.length, "character")}, ${many(current.quests.length, "quest")}` : "",
      status: current ? roomName() : "",
      tone: INK.grey,
      buttons: !roomId() ? [] : [
        ["Open file", openFile],
        current && [SAVES ? "Save as file" : "Copy as text", act(save)],
        current && ["Delete", act(async () => {
          const room = roomId();
          if ((await ext.ui.confirm("Delete the story of this room?", { yes: "Delete" })) && room === roomId()) {
            leave();
            drop();
          }
        })],
      ].filter(Boolean),
    });
  },
};

ext.parts = { ...ext.parts, openFile, questPages: { quests: tasks, steps, file } };
