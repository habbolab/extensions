const ext = oc.extension();
const MAX_LINES = 2000;
const lines = [];
const state = ext.state({ filter: "" });

ext.game.on("message", ({ type, user, text }) => {
  lines.push({ time: new Date().toTimeString().slice(0, 8), type, name: user?.name ?? "?", text });
  if (lines.length > MAX_LINES) lines.shift();
  view.refresh();
});
ext.game.on("roomEnter", ({ id }) => {
  if (!lines.length) return;
  lines.push({ time: new Date().toTimeString().slice(0, 8), type: "room", name: "", text: `Room ${id}` });
  view.refresh();
});
const textOf = (line) => (line.type === "chat" ? line.text : `(${line.type}) ${line.text}`);

const shown = () => {
  const filter = state.filter.trim().toLowerCase();
  return filter ? lines.filter((line) => line.name.toLowerCase().includes(filter) || line.text.toLowerCase().includes(filter)) : lines;
};

const view = ext.ui.window({ title: "Chat log", width: 460, watch: state }, (ui) => [
  ui.input("Filter", state.ref("filter")),
  ui.table({
    height: 260,
    follow: true,
    columns: [["time", "Time", 0.16], ["name", "Name", 0.22], ["text", "Text", 0.62]],
    rows: shown,
    format: (line, column) => (column === "text" ? textOf(line) : line[column]),
  }),
  ui.row(
    ui.button("Copy", () => navigator.clipboard?.writeText(shown().map((line) => `${line.time} ${line.name ? `${line.name}: ` : ""}${textOf(line)}`).join("\n"))),
    ui.button("Clear", () => {
      lines.length = 0;
      view.refresh();
    }, { red: true }),
  ),
]);

ext.ui.command(":chatlog", () => view.open());
ext.ui.menu("Chat log", () => view.open());
