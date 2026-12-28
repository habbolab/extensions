const ext = oc.extension();
const { xml, INK, MOST, LONGEST, rules, rankNow, verdict, rowsOf, seen, personMenu, twoLines, copy, roomName, dateOf, timeOf } = ext.parts;
const { field, action, menu, table } = xml;

const run = ext.state({ at: 0, said: [], person: 0, start: 0 });
const state = ext.state({ typed: "" });

const restart = () => Object.assign(run, { at: 0, said: [], person: seen.person?.id ?? 0, start: 0 });
// Another person is another training.
seen.watch((key) => key === "person" && seen.person.id !== run.person && restart());

const fill = (line) =>
  line.includes("{name}") && !seen.person
    ? null
    : line.replaceAll("{name}", () => seen.person?.name ?? "").replaceAll("{rank}", () => rankNow()?.name ?? "").replaceAll("{me}", () => ext.game.me?.name ?? "").slice(0, LONGEST.line);
// One press, one line.
function sayStep(now = Date.now()) {
  const step = rules.script[run.at];
  if (step === undefined) return;
  if (!ext.game.room) return ext.ui.toast("You are not in a room");
  const line = fill(step);
  if (line === null) return ext.ui.toast("Choose who you train");
  // A rules file can come from somebody else, and a line like this is a command.
  if (!line.trim() || line.trim().startsWith(":")) return ext.ui.toast("This line can not be said");
  ext.game.say(line);
  run.start ||= now;
  run.said = [...new Set([...run.said, run.at])];
  run.at++;
}
const back = () => (run.at = Math.max(0, run.at - 1));
function addStep(line) {
  const text = line.trim().slice(0, LONGEST.line);
  if (!text || rules.script.length >= MOST.script) return false;
  rules.script = [...rules.script, text];
  return true;
}
function removeStep(at) {
  if (rules.script[at] === undefined) return;
  rules.script = rules.script.filter((_, each) => each !== at);
  run.said = run.said.filter((each) => each !== at).map((each) => (each > at ? each - 1 : each));
}
function moveStepUp(at) {
  if (at < 1 || rules.script[at] === undefined) return;
  const script = [...rules.script];
  [script[at - 1], script[at]] = [script[at], script[at - 1]];
  rules.script = script;
  run.said = run.said.map((each) => (each === at ? at - 1 : each === at - 1 ? at : each));
  run.at = at - 1;
}
const chosen = () => Math.min(run.at, rules.script.length - 1);

function logText(now = Date.now()) {
  const rank = rankNow();
  const asked = rowsOf().filter(({ ok }) => ok !== undefined);
  const missing = asked.filter(({ ok }) => ok === false).map(({ what, needs }) => `${what} ${needs}`);
  return [
    `Trainee: ${seen.person?.name ?? ""}`,
    `Trainer: ${ext.game.me?.name ?? ""}`,
    `Room: ${roomName()}`,
    `Date: ${dateOf(run.start || now)} ${timeOf(run.start || now)} to ${timeOf(now)}`,
    `Script lines said: ${run.said.length} of ${rules.script.length}`,
    ...(rank && asked.length ? [`Rank: ${rank.name}`, `Check: ${verdict(rank, asked)}`, ...(missing.length ? [`Missing: ${missing.join("; ")}`] : [])] : []),
  ].join("\n");
}

const trainingPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "step", "none") + field(0, 137, w - 112, "new_step", "New line, with {name}, {rank} or {me}") + action(w - 104, 136, 104, "add_step", "Add", "green", 26) +
    menu(0, 169, w - 296, "trainee") + action(w - 288, 168, 88, "up", "Move up", "", 26) + action(w - 192, 168, 88, "cut", "Remove", "", 26) + action(w - 96, 168, 96, "log", "Copy log", "", 26) + table(0, 202, w, h - 202, "script"),
  setUp(view) {
    view.typed("new_step", (text) => (state.typed = text));
    view.onClick("add_step", () => {
      if (!addStep(state.typed)) return;
      state.typed = "";
      view.fill("new_step", "");
      view.show("new_step_hint", true);
    });
    personMenu(view, "trainee");
    view.onClick("up", () => moveStepUp(chosen()));
    view.onClick("cut", () => removeStep(chosen()));
    view.onClick("log", () => (seen.person ? copy(logText(), "Copied the log") : ext.ui.toast("Choose who you train")));
    view.table("script", [["Step", ({ at }) => at + 1, 0.09], ["Line", ({ line }) => line, 0.79], ["", ({ at }) => (run.said.includes(at) ? "Said" : ""), 0.12]], ({ at }) => at, ({ at }) => (run.at = at));
  },
  draw(view) {
    const rows = rules.script.map((line, at) => ({ line, at }));
    view.tables.script.show(rows, rows[run.at] ?? null);
    if (!rows.length) return view.card("step", { title: "No script yet" });
    const step = rules.script[run.at];
    const line = step === undefined ? "" : fill(step);
    const [first, rest] = step === undefined ? ["All lines done", ""] : twoLines(line ?? step, view.w - 140);
    view.card("step", {
      title: step === undefined ? `${run.said.length} of ${rows.length} said` : `Step ${run.at + 1} of ${rows.length}`,
      from: seen.person ? `Training ${seen.person.name}` : "Nobody chosen", status: first, counts: rest, tone: line === null ? INK.soft : INK.green,
      buttons: [step !== undefined && ["Say", () => sayStep()], ["Back", back], ["Restart", restart]],
    });
  },
};

ext.parts = { ...ext.parts, run, sayStep, restart, addStep, removeStep, moveStepUp, logText, trainingPage };
