const ext = oc.extension();
const { View, xml, search, remembered, itemsFor, refresh, known } = ext.parts;
const { field, table } = xml;

const WIDE = 560;
const HIGH = 480;
const ROW = 20;
const HEADER = 30;

const state = ext.state({ query: "", at: 0 });
let shown = [];
let first = 0;
let listed = null;

const rows = () => Math.max(3, Math.floor((view.h - 40 - HEADER) / ROW));

const results = () => {
  const found = search(itemsFor(state.query), state.query, ext.storage.get("recent", []));
  // A command typed in full always comes first.
  const typed = found.findIndex((item) => item.key === "typed");
  if (typed > 0) found.unshift(...found.splice(typed, 1));
  return found;
};

function choose(item) {
  if (!item) return;
  view.close();
  if (item.key !== "typed") ext.storage.set("recent", remembered(ext.storage.get("recent", []), item.key));
  ext.guard(item.run, `running ${item.name}`)();
}

const view = new View({
  id: "command-palette",
  title: "Search",
  width: WIDE,
  height: HIGH,
  command: ":k",
  watch: [state, known, ext.game],
  head: () => ["Search", shown.length === 1 ? "1 result" : `${shown.length} results`],
  onOpen: () => {
    Object.assign(state, { query: "", at: 0 });
    view.fill("find", "");
    refresh();
    // The chat takes the caret back after a command, so it is taken after that.
    ext.setTimeout(focus, 60);
  },
  pages: {
    find: {
      xml: (w, h) => field(0, 0, w, "find", "Search") + table(0, 32, w, h - 32, "found"),
      setUp: (view) => {
        view.typed("find", (text) => Object.assign(state, { query: text, at: 0 }));
        view.table("found", [["Name", (item) => item.name, 0.55], ["", (item) => item.detail, 0.3], ["", (item) => item.kind, 0.15]], (item) => item.key, () => {});
        // A click runs a row, also the one that is already marked.
        view.tables.found.view.onRowClickedCallback = ext.guard((row) => choose(row?.data.item), "a click on a row");
      },
      draw: (view) => {
        const key = `${state.query}\u0001${known.version}`;
        // The cursor goes to the top when something else is searched, and stays where it is when rows only change.
        if (key !== listed) first = 0;
        listed = key;
        shown = results();
        const at = Math.max(0, Math.min(state.at, shown.length - 1));
        const most = rows();
        first = Math.max(0, Math.min(first, at), at - most + 1);
        view.tables.found.show(shown.slice(first, first + most), shown[at] ?? null);
        view.write("head_text", shown.length === 1 ? "1 result" : `${shown.length} results`);
      },
    },
  },
});

function focus() {
  if (view.isOpen) view.find("find")?.focus();
}

const move = (by) => {
  if (shown.length) state.at = (Math.min(state.at, shown.length - 1) + by + shown.length) % shown.length;
};
const KEYS = {
  ArrowDown: () => move(1),
  ArrowUp: () => move(-1),
  PageDown: () => (state.at = Math.min(shown.length - 1, state.at + rows())),
  PageUp: () => (state.at = Math.max(0, state.at - rows())),
  Enter: () => choose(results()[Math.min(state.at, shown.length - 1)]),
  Escape: () => view.close(),
};

const combo = (event) => (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k";

// Before the game sees the key, so it does not also type or send it.
ext.listen(window, "keydown", (event) => {
  const run = combo(event) ? () => view.toggle() : view.isOpen && view.find("find")?.focused && !event.isComposing ? KEYS[event.key] : null;
  if (!run) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat || /Arrow|Page/.test(event.key)) run();
}, true);
