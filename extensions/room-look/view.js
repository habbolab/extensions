const ext = oc.extension();
const { xml, View, pages, state, kept, known, mine, here, nameOf, onlyHere, isReal, lookOf, findTexts, setText, resetText, resetTexts, realText, textOf, toLine, fromLine } = ext.parts;
const { about, field, action, menu, table, CARD } = xml;

const TOP = CARD + 8;
const words = ext.state({ query: "", which: "all", key: "" });
const changed = () => Object.keys(mine.texts).length;

pages.texts = {
  xml: (w, h) =>
    about(0, 0, w, "text", "none") + field(0, TOP, w - 128, "query", "Search") + menu(w - 120, TOP, 120, "which") + table(0, TOP + 32, w, h - TOP - 66, "found") +
    field(0, h - 26, w - 90, "text", "Text") + action(w - 82, h - 27, 82, "text_save", "Save", "green", 26),
  setUp(view) {
    view.menu("which", [["all", "All texts"], ["changed", "Changed"]], words.ref("which"));
    view.table("found", [["Text", ({ text }) => toLine(text), 0.6], ["Key", ({ key }) => key, 0.4]], ({ key }) => key, ({ key }) => {
      words.key = key;
      view.fill("text", toLine(textOf(key)));
    });
    view.typed("query", (query) => (words.query = query));
    view.typed("text");
    view.onClick("text_save", () => {
      const text = fromLine(view.valueOf("text"));
      if (!words.key || !text) return;
      if (text === realText(words.key)) resetText(words.key);
      else setText(words.key, text);
    });
  },
  draw(view) {
    const { found, count } = findTexts(words.query, words.which === "changed");
    const { key } = words;
    view.tables.found.show(found, found.find((row) => row.key === key));
    this.count = count;
    const own = key in mine.texts;
    view.card("text", {
      title: key || "No text chosen",
      from: toLine(realText(key)),
      status: own ? "Changed" : "",
      counts: own ? toLine(textOf(key)) : "",
      buttons: [null, own ? ["Reset", () => (resetText(key), view.fill("text", toLine(textOf(key))))] : null, changed() ? ["Reset all", resetAll] : null],
    });
  },
};
const resetAll = async () => {
  if (await ext.ui.confirm(`Reset ${changed()} ${changed() === 1 ? "text" : "texts"}?`, { yes: "Reset" })) resetTexts();
};

const found = () => findTexts(words.query, words.which === "changed").count;
const HEADS = {
  colours: () => ["Colours", isReal(lookOf()) ? "The real look" : "Only on your screen"],
  paper: () => ["Paper", `${ext.parts.papersOf(state.kind).length} ${state.kind === "floor" ? "floors" : `${state.kind}s`}`],
  picture: () => ["Picture", `${known.pictures.length} kept`],
  texts: () => ["Texts", words.query || words.which === "changed" ? `${found().toLocaleString("en")} found` : `${changed()} changed`],
  looks: () => ["Looks", `${kept.looks.length} saved`],
};
const view = new View({
  id: "room_look", title: "Room look", command: ":look",
  sections: [["colours", "Colours"], ["paper", "Paper"], ["picture", "Picture"], ["texts", "Texts"], ["looks", "Looks"]],
  pages, head: (page) => HEADS[page](), foot: () => [here() ? nameOf(here()) : "No room", onlyHere() ? "Look of this room" : "Look of all rooms"],
  watch: [state, words, kept, known, mine, ext.game],
});
ext.parts.view = view;
