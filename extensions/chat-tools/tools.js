const ext = oc.extension();
const { xml, cut, View, COLOURS, LONGEST, options, savePhrase, removePhrase, movePhrase, fillIn } = ext.parts;
const { about, table, heading, menu, checkbox, field, action, CARD } = xml;

const WAYS = [["say", "Say"], ["shout", "Shout"], ["whisper", "Whisper"]];
const state = ext.state({ phrase: 0 });
const chosen = () => options.phrases.find(({ id }) => id === state.phrase);

const EDIT = CARD + 8;
const FOOT = 82;
const FIELDS = [["enter", "Enter"], ["shift", "Shift and Enter"], ["to", "Whisper to"], ["colour", "Colour"], ["onPhrase", "A phrase"]];
const page = {
  xml: (w, h) =>
    about(0, 0, w, "phrase", "none") +
    field(0, EDIT, 104, "word", "Word") + field(110, EDIT, w - 110 - 212, "text", "Text") +
    action(w - 206, EDIT, 66, "save", "Add", "green", 24) + action(w - 136, EDIT, 66, "fresh", "New", "", 24) + action(w - 66, EDIT, 66, "remove", "Remove", "", 24) +
    table(0, EDIT + 32, w, h - EDIT - 32 - FOOT, "phrases") +
    FIELDS.map(([name, caption], at) => {
      const x = Math.round((at * (w + 8)) / FIELDS.length);
      const wide = Math.floor((w + 8) / FIELDS.length) - 8;
      return heading(x + 2, h - FOOT + 8, caption) + (name === "to" ? field(x, h - FOOT + 28, wide, name, "Name") : menu(x, h - FOOT + 28, wide, name));
    }).join("") +
    checkbox(0, h - 22, 150, "bar", "Bar at the chat") + checkbox(Math.round((w + 8) / FIELDS.length), h - 22, 180, "wired", "Bar in wired texts"),
  setUp(view) {
    view.table("phrases", [["Type", ({ word }) => `.${word}`, 0.22], ["Text", ({ text }) => text, 0.78]], ({ id }) => id, ({ id }) => (state.phrase = id));
    for (const name of ["bar", "wired"]) view.box(name, options.ref(name));
    for (const name of ["enter", "shift"]) view.menu(name, WAYS, options.ref(name));
    view.menu("colour", [["", "None"], ...COLOURS], options.ref("colour"));
    view.menu("onPhrase", [["fill", "Is filled in"], ["send", "Is said at once"]], options.ref("onPhrase"));
    view.fill("to", options.to);
    view.typed("to", (name) => (options.to = name));
    view.find("text").maxChars = LONGEST;
    view.find("word").maxChars = 20;
    view.typed("word");
    view.typed("text");
    const pick = (id) => {
      state.phrase = id;
      view.filled = undefined;
      view.render();
    };
    view.onClick("save", () => {
      try {
        pick(savePhrase(chosen()?.id, view.valueOf("word"), view.valueOf("text")).id);
      } catch (error) {
        ext.ui.toast(error.message);
      }
    });
    view.onClick("fresh", () => pick(0));
    view.onClick("remove", () => {
      const at = options.phrases.findIndex(({ id }) => id === state.phrase);
      removePhrase(state.phrase);
      pick((options.phrases[at] ?? options.phrases.at(-1))?.id ?? 0);
    });
  },
  draw(view) {
    const phrase = chosen();
    const at = options.phrases.indexOf(phrase);
    view.tables.phrases.show(options.phrases, phrase);
    view.write("save", phrase ? "Save" : "Add");
    view.show("remove", Boolean(phrase));
    view.show("fresh", Boolean(phrase));
    if (view.filled !== state.phrase) {
      view.fill("word", phrase?.word ?? "");
      view.fill("text", phrase?.text ?? "");
      view.filled = state.phrase;
    }
    if (!phrase) return view.card("phrase", { title: options.phrases.length ? "New phrase" : "No phrases yet" });
    const [first, rest] = inTwo(phrase.text, view.w - 140);
    view.card("phrase", {
      title: `.${phrase.word}`, from: `${at + 1} of ${options.phrases.length}`, counts: first, line: rest,
      buttons: [["Fill in", () => fillIn(phrase.text)], at > 0 && ["Up", () => movePhrase(phrase.id, -1)], at < options.phrases.length - 1 && ["Down", () => movePhrase(phrase.id, 1)]].filter(Boolean),
    });
  },
};
const inTwo = (text, width) => {
  if (cut(text, width) === text) return [text, ""];
  const words = text.split(" ");
  let count = words.length;
  while (count > 1 && cut(words.slice(0, count).join(" "), width) !== words.slice(0, count).join(" ")) count--;
  return [words.slice(0, count).join(" "), words.slice(count).join(" ")];
};

const view = new View({
  id: "chat_tools", title: "Chat tools", watch: [options, state], command: ":chattools",
  pages: { page },
  head: () => ["Chat tools", `${options.phrases.length} ${options.phrases.length === 1 ? "phrase" : "phrases"}`],
});
ext.parts = { ...ext.parts, view, state };
