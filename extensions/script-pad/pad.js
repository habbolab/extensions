const ext = oc.extension();
const { xml, INK, View, scripts, live, find, add, update, textOf, copy, drop, toText, launch, stop, trust, ask, statusOf, outputOf, edit, showText, pictureOf } = ext.parts;
const { about, field, action, table, checkbox, CARD } = xml;
const BOTTOM = 34;

const state = ext.state({ find: "", picked: 0 });
const many = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const ago = (at) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : new Date(at).toLocaleDateString("en-CA");
};
const found = () => {
  const word = state.find.trim().toLowerCase();
  return scripts.filter((script) => !word || script.name.toLowerCase().includes(word) || textOf(script).toLowerCase().includes(word)).sort((a, b) => a.name.localeCompare(b.name));
};
const chosen = () => find(state.picked) ?? found()[0];
const wordsOf = (id) => {
  const { state: how, line } = statusOf(id);
  if (how === "running") return ["Running", INK.green];
  if (how === "failed") return [line ? `Error on line ${line}` : "Stopped by an error", INK.red];
  if (how === "done") return ["Done", INK.green];
  return [how === "stopped" ? "Stopped" : "Not run yet", INK.grey];
};

const open = (id) => {
  state.picked = id;
  edit(id);
};
const remove = async ({ id, name }) => {
  if (!(await ask(`Remove ${name}?`, { yes: "Remove" }))) return;
  stop(id);
  drop(id);
};
const itself = {
  get: () => Boolean(chosen()?.auto),
  set: async (on) => {
    const script = chosen();
    if (script && (!on || (await trust(script.id, "Allow")))) update(script.id, { auto: on });
    view.render();
  },
};

const page = {
  xml: (w, h) =>
    about(0, 0, w, "script") +
    field(0, CARD + 8, w - 216, "find", "Search") +
    action(w - 208, CARD + 8, 100, "import", "Import") +
    action(w - 100, CARD + 8, 100, "new", "New script", "green") +
    table(0, CARD + 40, w, h - CARD - 40 - BOTTOM, "list") +
    checkbox(0, h - 23, 160, "auto", "Starts by itself") +
    action(w - 316, h - 25, 100, "copy", "Copy") +
    action(w - 208, h - 25, 100, "export", "Export") +
    action(w - 100, h - 25, 100, "all", "Export all"),
  setUp(view) {
    view.table("list", [
      ["Script", (script) => script.name, 0.44],
      ["State", (script) => wordsOf(script.id)[0], 0.22],
      ["By itself", (script) => (script.auto ? "Yes" : "No"), 0.14],
      ["Changed", (script) => ago(script.at), 0.2],
    ], (script) => script.id, (script) => (state.picked = script.id));
    view.typed("find", (words) => (state.find = words));
    view.box("auto", itself);
    view.onClick("new", () => open(add({ name: "New script", trusted: true }).id));
    view.onClick("import", () => showText("", (id) => (state.picked = id)));
    view.onClick("copy", () => chosen() && (state.picked = copy(chosen().id).id));
    view.onClick("export", () => chosen() && showText(toText([chosen()])));
    view.onClick("all", () => scripts.length && showText(toText(scripts.toArray())));
  },
  draw(view) {
    const script = chosen();
    view.tables.list.show(found(), script);
    for (const name of ["auto_row", "copy", "export", "all"]) view.show(name, Boolean(script));
    if (!script) return view.card("script", { title: scripts.length ? "Nothing found" : "No scripts" });
    const { id, name, trusted, draft } = script;
    const running = statusOf(id).state === "running";
    const [status, tone] = wordsOf(id);
    const last = outputOf(id).at(-1);
    view.card("script", {
      picture: pictureOf(textOf(script)),
      title: name,
      from: [many(textOf(script).trimEnd().split("\n").length, "line"), draft !== null && "not saved", !trusted && "not run before"].filter(Boolean).join(", "),
      status,
      tone,
      counts: last?.text ?? "",
      line: last?.time ?? "",
      buttons: [running ? ["Stop", () => stop(id)] : ["Run", () => launch(id)], ["Edit", () => open(id)], ["Remove", () => remove(script)]],
    });
  },
};

const view = new View({
  id: "script_pad",
  title: "Script pad",
  pages: { list: page },
  head: () => {
    const running = scripts.filter(({ id }) => statusOf(id).state === "running").length;
    return ["Script pad", running ? `${many(scripts.length, "script")}, ${running} running` : many(scripts.length, "script")];
  },
  watch: [state, scripts, live],
  command: ":scripts",
});
ext.parts = { ...ext.parts, view };
