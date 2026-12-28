const ext = oc.extension();
const { xml, INK, data, up, fill, say, addLine, removeLine, twoLines } = ext.parts;
const { field, action, table } = xml;

const state = ext.state({ chosen: 0, typed: "" });
const chosen = () => data.lines.find(({ id }) => id === state.chosen) ?? data.lines[0];

const linesPage = {
  xml: (w, h) => xml.about(0, 0, w, "line", "none") + field(0, 137, w - 112, "new_line", "New line, with {name}, {score} or {word}") + action(w - 104, 136, 104, "add_line", "Add", "green", 26) + table(0, 170, w, h - 170, "lines"),
  setUp(view) {
    view.typed("new_line", (text) => (state.typed = text));
    view.onClick("add_line", () => {
      if (!addLine(state.typed)) return;
      Object.assign(state, { typed: "", chosen: data.lines.at(-1).id });
      view.fill("new_line", "");
      view.show("new_line_hint", true);
    });
    view.table("lines", [["Line", ({ text }) => text, 1]], ({ id }) => id, ({ id }) => (state.chosen = id));
  },
  draw(view) {
    const line = chosen();
    view.tables.lines.show(data.lines, line ?? null);
    if (!line) return view.card("line", { title: "No lines" });
    const sent = fill(line.text);
    const [first, rest] = twoLines(sent ?? line.text, view.w - 140);
    view.card("line", {
      title: "What you say", from: up() ? `${up().name} is up` : "Nobody is up", status: first, counts: rest, tone: sent === null ? INK.soft : INK.green,
      buttons: [["Say", () => say(line.text)], ["Remove", () => removeLine(line.id)]],
    });
  },
};

ext.parts.linesPage = linesPage;
