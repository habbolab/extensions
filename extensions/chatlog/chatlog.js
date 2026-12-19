const ext = oc.extension();
const lines = ext.list("lines", { max: 2000 });
const state = ext.state({ filter: "" });
const now = () => new Date().toTimeString().slice(0, 8);

ext.game.on("message", ({ type, user, text }) => lines.push({ time: now(), type, name: user?.name ?? "?", text }));
ext.game.on("roomEnter", ({ id }) => lines.length && lines.push({ time: now(), type: "room", name: "", text: `Room ${id}` }));

const textOf = (line) => (line.type === "chat" ? line.text : `(${line.type}) ${line.text}`);
const shown = () => {
  const filter = state.filter.trim().toLowerCase();
  return filter ? lines.filter((line) => line.name.toLowerCase().includes(filter) || line.text.toLowerCase().includes(filter)) : lines.toArray();
};

ext.ui.window({ title: "Chat log", width: 460, watch: [state, lines], command: ":chatlog", menu: true }, (ui) => [
  ui.input("Filter", state.ref("filter")),
  ui.table({
    height: 260,
    follow: true,
    columns: [{ label: "Time", value: "time", width: 0.16 }, { label: "Name", value: "name", width: 0.22 }, { label: "Text", value: textOf }],
    rows: shown,
  }),
  ui.row(
    ui.copy("Copy", () => shown().map((line) => `${line.time} ${line.name ? `${line.name}: ` : ""}${textOf(line)}`).join("\n")),
    ui.button("Clear", () => lines.clear(), { kind: "red" }),
  ),
]);
