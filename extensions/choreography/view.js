const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, shows, playing, stop, toggle, MOST_STEPS, MOST_TEXT, WAITS, KEYS, TYPES, choicesOf, labelOf, stepOf, lengthOf } = ext.parts;
const { about, menu, field, table, action, line, container, CARD } = xml;

const TOP = CARD + 8;

const state = ext.state({ show: "", type: "dance", value: 1, wait: 2, text: "", step: -1, named: "" });
const current = () => shows.find((show) => show.id === state.show) ?? shows.find(() => true) ?? null;
const change = (show, changes) => shows.update((each) => each.id === show.id, changes);

function newShow(name) {
  const clean = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  const id = `${Date.now()}-${shows.length}`;
  shows.push({ id, name: clean || `Show ${shows.length + 1}`, key: "", repeat: false, steps: [] });
  Object.assign(state, { show: id, step: -1 });
}

// What the value menu shows belongs to the type, so it starts at the first of the new one.
const value = () => {
  if (state.type === "say") return state.text;
  const choices = choicesOf(state.type);
  return choices.some(([each]) => each === state.value) ? state.value : choices[0]?.[0] ?? 0;
};
// Changes the steps of the show on screen. A show that plays stops first.
function edit(run) {
  const show = current();
  if (!show) return;
  if (playing.id === show.id) stop();
  const steps = [...show.steps];
  const at = Math.min(state.step, steps.length - 1);
  state.step = run(steps, at) ?? at;
  change(show, { steps });
}
function made() {
  const step = stepOf(state.type, value(), state.wait);
  if (!step) ext.ui.toast(state.type === "say" ? "Write a line that does not start with : or _" : "That is not possible now");
  return step;
}
const add = () => {
  if (!current()) newShow();
  const step = made();
  if (step) edit((steps, at) => {
    if (steps.length >= MOST_STEPS) return at;
    steps.splice(at < 0 ? steps.length : at + 1, 0, step);
    return at < 0 ? -1 : at + 1;
  });
};
const replace = () => {
  const step = made();
  if (step) edit((steps, at) => {
    if (at >= 0) steps[at] = step;
  });
};
const shift = (by) => edit((steps, at) => {
  const to = at + by;
  if (at < 0 || to < 0 || to >= steps.length) return at;
  [steps[at], steps[to]] = [steps[to], steps[at]];
  return to;
});
const remove = () => edit((steps, at) => {
  if (at >= 0) steps.splice(at, 1);
  return Math.min(at, steps.length - 1);
});

const rowsOf = (show) => (show?.steps ?? []).map((step, at) => ({ ...step, at }));
const seconds = (count) => (count < 60 ? `${count} seconds` : `${Math.floor(count / 60)} min ${count % 60} s`);

const timeline = {
  xml: (w, h) => {
    const step = Math.min(84, Math.floor((w - 144) / 4));
    return (
      about(0, 0, w, "show", "none") +
      table(0, TOP, w, h - TOP - 68, "steps") +
      menu(0, h - 60, 130, "type") +
      menu(138, h - 60, w - 334, "value") + container(138, h - 60, w - 334, 24, "say", field(0, 0, w - 334, "text", "What to say")) +
      menu(w - 188, h - 60, 90, "wait") + action(w - 90, h - 62, 90, "add", "Add", "green", 28) +
      [["up", "Up"], ["down", "Down"], ["replace", "Change"], ["remove", "Remove"]].map(([name, caption], at) => action(at * step, h - 28, step - 6, name, caption, "", 28)).join("") +
      line(w - 136, h - 22, 30, "key_caption", { ink: INK.text }) + menu(w - 100, h - 26, 100, "key")
    );
  },
  setUp(view) {
    view.setText("key_caption", "Key");
    view.menu("type", TYPES, state.ref("type"));
    view.menu("value", () => choicesOf(state.type), { get: value, set: (picked) => (state.value = picked) });
    view.menu("wait", WAITS.map((wait) => [wait, `${wait} s`]), state.ref("wait"));
    view.menu("key", KEYS, {
      get: () => current()?.key ?? "",
      set: (key) => {
        const show = current();
        if (!show) return;
        // One key, one show.
        if (key) shows.update((each) => each.key === key, { key: "" });
        change(show, { key });
      },
    });
    view.typed("text", (text) => (state.text = text.slice(0, MOST_TEXT)));
    view.table("steps", [["No.", ({ at }) => at + 1, 0.1], ["Step", labelOf, 0.72], ["Then wait", ({ wait }) => `${wait} s`, 0.18]], ({ at }) => at, ({ at, type, value: picked, wait }) =>
      Object.assign(state, { step: at, type, wait, ...(type === "say" ? { text: picked } : { value: picked }) }));
    view.onClick("add", add);
    view.onClick("replace", replace);
    view.onClick("up", () => shift(-1));
    view.onClick("down", () => shift(1));
    view.onClick("remove", remove);
  },
  draw(view) {
    const show = current();
    const rows = rowsOf(show);
    view.tables.steps.show(rows, rows[state.step] ?? null);
    const say = state.type === "say";
    view.show("value", !say && state.type !== "pause");
    view.show("say", say);
    if (say && view.valueOf("text") !== state.text) view.fill("text", state.text);
    const on = Boolean(show) && playing.id === show.id;
    view.card("show", {
      title: show?.name ?? "No show yet",
      from: show ? `${rows.length} ${rows.length === 1 ? "step" : "steps"}, ${seconds(lengthOf(show.steps))}${show.repeat ? ", again and again" : ""}` : "",
      status: on ? `Playing step ${playing.at} of ${rows.length}` : playing.note || (roomId() ? (rows.length ? "Ready" : "") : "Go into a room"),
      tone: on ? INK.amber : INK.green,
      counts: show?.key ? `Key ${show.key}` : "",
      buttons: show
        ? [on ? ["Stop", () => stop()] : rows.length && roomId() ? ["Play", () => toggle(current())] : ["New show", () => newShow()], [show.repeat ? "Play once" : "Repeat", () => (on && stop(), change(current(), { repeat: !current().repeat }))]]
        : [["New show", () => newShow()]],
    });
  },
};

const named = () => shows.find((show) => show.id === state.named) ?? null;
const list = {
  xml: (w, h) =>
    about(0, 0, w, "pick", "none") +
    field(0, TOP, w - 216, "name", "Name of a show") + action(w - 208, TOP - 2, 100, "make", "New", "green", 28) + action(w - 100, TOP - 2, 100, "rename", "Rename", "", 28) +
    table(0, TOP + 32, w, h - TOP - 32, "shows"),
  setUp(view) {
    view.table("shows", [["Show", ({ name }) => name, 0.6], ["Steps", ({ steps }) => steps.length, 0.2], ["Key", ({ key }) => key, 0.2]], ({ id }) => id, ({ id }) => Object.assign(state, { named: id, show: id, step: -1 }));
    view.typed("name");
    view.onClick("make", () => {
      newShow(view.valueOf("name"));
      state.named = state.show;
      view.fill("name", "");
    });
    view.onClick("rename", () => {
      const clean = view.valueOf("name").trim().slice(0, 40);
      if (!named() || !clean) return;
      change(named(), { name: clean });
      view.fill("name", "");
    });
  },
  draw(view) {
    const show = named();
    view.tables.shows.show(shows.toArray(), show);
    view.show("rename", Boolean(show));
    view.card("pick", {
      title: show?.name ?? (shows.length ? "No show picked" : "No shows"),
      from: show ? `${show.steps.length} steps, ${seconds(lengthOf(show.steps))}` : "",
      counts: show?.key ? `Key ${show.key}` : "",
      buttons: show
        ? [["Open", () => view.go("show")], ["Delete", async () => {
            if (!(await ext.ui.confirm(`Delete "${show.name}"?`, { title: "Delete show", yes: "Delete", no: "Keep" }))) return;
            if (playing.id === show.id) stop();
            shows.remove((each) => each.id === show.id);
            Object.assign(state, { named: "", show: "", step: -1 });
          }]]
        : [],
    });
  },
};

const view = new View({
  id: "choreography",
  title: "Choreography",
  sections: [["show", "Show"], ["shows", "Shows"]],
  pages: { show: timeline, shows: list },
  head: () => ["Choreography", roomId() ? roomName() : "No room"],
  watch: [ext.game, state, shows, playing, { watch: onVisit }],
  command: ":choreo",
});
ext.parts.view = view;
ext.parts.state = state;
