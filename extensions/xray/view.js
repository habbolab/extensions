const ext = oc.extension();
const { View, xml, INK, choice, apply, why, items, forget } = ext.parts;
const { about, heading, field, table, action, CARD } = xml;

const ROW = CARD + 8;
const LIST = ROW + 36;
const STEP = 0.5;
const state = ext.state({ find: "", hidden: 0 });

const titleOf = (item) => item.name || item.className;
// The furni of the room, counted by type.
function types() {
  const found = new Map();
  for (const item of items()) {
    const row = found.get(item.className) ?? { key: item.className, title: titleOf(item), count: 0 };
    row.count++;
    found.set(item.className, row);
  }
  const find = state.find.trim().toLowerCase();
  return [...found.values()].filter(({ title }) => title.toLowerCase().includes(find)).sort((a, b) => a.title.localeCompare(b.title));
}
const toggle = (key) => (choice.types = choice.types.includes(key) ? choice.types.filter((each) => each !== key) : [...choice.types, key]);
const height = (z) => (choice.height = z === null ? null : Math.max(0, Math.round(z * 100) / 100));
const highest = () => Math.max(0, ...(ext.game.room?.furni ?? []).map(({ z }) => z));
const lower = () => height(choice.height === null ? Math.floor(highest() / STEP) * STEP : choice.height - STEP);
const higher = () => height(choice.height === null ? null : choice.height >= highest() ? null : choice.height + STEP);

function update() {
  const count = apply(view.isOpen);
  if (state.hidden !== count) state.hidden = count;
}
choice.watch(update);
ext.game.watch(update);
// A game can start and end without anything in the room changing.
ext.setInterval(() => {
  update();
  view.render();
}, 500);
ext.game.on("roomLeave", forget);
ext.game.on("roomEnter", forget);

const view = new View({
  id: "xray",
  title: "X-ray",
  width: 560,
  height: 540,
  pages: {
    xray: {
      xml: (w, h) =>
        about(0, 0, w, "peel", "none") +
        heading(2, ROW + 5, "From height") + field(90, ROW, 70, "height", "Off") + action(166, ROW, 32, "lower", "-", "", 26) + action(202, ROW, 32, "higher", "+", "", 26) +
        field(w - 190, ROW, 190, "find", "Search") +
        table(0, LIST, w, h - LIST, "types"),
      setUp(view) {
        view.onClick("lower", lower);
        view.onClick("higher", higher);
        view.typed("find", (text) => (state.find = text));
        view.typed("height", (text) => {
          const z = Number(text.replace(",", "."));
          if (text.trim() === "") height(null);
          else if (Number.isFinite(z) && z !== choice.height) height(z);
        });
        view.table("types", [["Furni", ({ title }) => title, 0.62], ["Here", ({ count }) => count, 0.16], ["", ({ key }) => (choice.types.includes(key) ? "Hidden" : ""), 0.22]], ({ key }) => key, ({ key }) => toggle(key));
      },
      draw(page) {
        const off = why();
        const chosen = choice.height !== null || choice.types.length > 0;
        page.card("peel", {
          title: state.hidden ? `${state.hidden} furni hidden` : "Nothing hidden",
          from: [choice.height === null ? "" : `From height ${choice.height}`, choice.types.length ? `${choice.types.length} ${choice.types.length === 1 ? "type" : "types"}` : ""].filter(Boolean).join(", "),
          status: off || (state.hidden ? "Only on your screen" : ""),
          tone: off ? INK.amber : INK.green,
          buttons: chosen ? [["Show all", forget]] : [],
        });
        const shown = choice.height === null ? "" : String(choice.height);
        if (Number(page.valueOf("height").replace(",", ".")) !== choice.height && !(shown === "" && page.valueOf("height") === "")) page.fill("height", shown);
        page.show("height_hint", !page.valueOf("height"));
        page.tables.types.show(ext.game.room ? types() : [], null);
      },
    },
  },
  head: () => ["X-ray", ext.game.room ? `${items().length} furni in the room` : ""],
  watch: [state, choice, ext.game],
  command: ":xray",
  onOpen: update,
});
// Closing the window brings everything back.
ext.setInterval(() => !view.isOpen && (choice.height !== null || choice.types.length) && (forget(), update()), 200);
