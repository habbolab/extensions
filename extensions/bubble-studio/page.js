const ext = oc.extension();
const { xml, View, cut, FILLS, INKS, options, usualOptions, personOf, setPerson } = ext.parts;
const { about, heading, menu, checkbox, table, field, action, CARD, INK } = xml;

const SIZES = [[1, "As usual"], [1.15, "A bit larger"], [1.3, "Large"], [1.5, "Larger"], [1.75, "Largest"]];
const NAMES = [[true, "Shown"], [false, "Hidden"]];
const MARKS = [[false, "The words"], [true, "Whole bubble"]];
const choices = (list) => list.map(([key, caption]) => [key, caption]);
const captionOf = (list, key) => (key ? (list.find(([each]) => each === key)?.[1] ?? "") : "");

const state = ext.state({ picked: "" });

// Who is here now, and who you set something for.
function people() {
  const found = new Map(Object.keys(options.people).map((name) => [name, { name }]));
  for (const user of ext.game.room?.users ?? []) if (user.kind === "user") found.set(user.name, { name: user.name, figure: user.figure, here: true });
  return [...found.values()].sort((a, b) => Boolean(b.here) - Boolean(a.here) || a.name.localeCompare(b.name));
}
const picked = () => people().find(({ name }) => name === state.picked);
const ofPerson = (key) => ({ get: () => personOf(state.picked)[key] ?? "", set: (value) => state.picked && setPerson(state.picked, key, value) });

const changed = () => Object.entries(usualOptions()).some(([key, value]) => JSON.stringify(options[key]) !== JSON.stringify(value));

// Below this height the card makes way for the table.
const LOW = 420;
let low = false;
const reset = (view) => {
  Object.assign(options, usualOptions());
  view.fill("keywords", "");
  view.show("keywords_hint", true);
};
const page = {
  xml: (w, h) => {
    low = h < LOW;
    const TOP = low ? 0 : CARD + 8;
    const column = Math.floor((w + 8) / 4);
    const titled = (at, top, name, caption) => heading(at * column + 2, top, caption) + menu(at * column, top + 18, column - 8, name);
    const own = TOP + 130;
    return (low ? action(column, TOP + 98, column - 8, "low_reset", "All as usual", "", 26) : about(0, 0, w, "me", "avatar")) +
      titled(0, TOP, "size", "Size") + titled(1, TOP, "fill", "Bubble") + titled(2, TOP, "name", "Name colour") + titled(3, TOP, "names", "Names") +
      heading(2, TOP + 50, "Keywords") + field(0, TOP + 68, 2 * column - 8, "keywords", "Words, with commas") +
      titled(2, TOP + 50, "mark", "Keyword colour") + titled(3, TOP + 50, "whole", "Highlight") +
      checkbox(0, TOP + 100, column, "time", "Time of each line") +
      heading(2, own + 4, "Per person") + menu(2 * column, own, column - 8, "own_fill") + menu(3 * column, own, column - 8, "own_name") +
      table(0, own + 30, w, h - own - 30, "people");
  },
  setUp(view) {
    view.menu("size", SIZES, options.ref("size"));
    view.menu("fill", choices(FILLS), options.ref("fill"));
    view.menu("name", choices(INKS), options.ref("name"));
    view.menu("names", NAMES, options.ref("names"));
    view.menu("mark", choices(INKS.slice(1)), options.ref("mark"));
    view.menu("whole", MARKS, options.ref("whole"));
    view.box("time", options.ref("time"));
    view.fill("keywords", options.keywords);
    view.typed("keywords", (words) => (options.keywords = words));
    view.menu("own_fill", [["", "Bubble of all"], ...choices(FILLS.slice(1))], ofPerson("fill"));
    view.menu("own_name", [["", "Name of all"], ...choices(INKS.slice(1))], ofPerson("name"));
    if (low) view.onClick("low_reset", () => reset(view));
    view.table(
      "people",
      [
        ["Person", ({ name }) => cut(name, 200), 0.4],
        ["Bubble", ({ name }) => captionOf(FILLS, personOf(name).fill), 0.22],
        ["Name", ({ name }) => captionOf(INKS, personOf(name).name), 0.22],
        ["Here", ({ here }) => (here ? "yes" : ""), 0.16],
      ],
      ({ name }) => name,
      ({ name }) => (state.picked = state.picked === name ? "" : name),
    );
  },
  draw(view) {
    const one = picked();
    const any = changed();
    const own = Object.keys(options.people).length;
    if (low) view.show("low_reset", any);
    else view.card("me", {
      figure: one ? one.figure : ext.game.me?.figure,
      title: one?.name ?? "Everybody",
      from: "Only on your screen",
      status: any ? "Your own bubbles" : "As the hotel draws them",
      tone: any ? INK.green : INK.grey,
      counts: own ? `${own} with their own look` : "",
      buttons: any ? [["All as usual", () => reset(view)]] : [],
    });
    view.show("keywords_hint", !view.valueOf("keywords"));
    for (const name of ["own_fill", "own_name"]) {
      view.find(name)[one ? "enable" : "disable"]?.();
      view.find(name).blend = one ? 1 : 0.5;
    }
    const rows = people();
    view.tables.people.show(rows, rows.find(({ name }) => name === state.picked) ?? null);
  },
};

const view = new View({
  id: "bubble_studio",
  title: "Bubble studio",
  command: ":bubbles",
  watch: [ext.game, options, state],
  pages: { page },
  head: () => ["Bubble studio", "How chat looks to you"],
});
ext.parts = { ...ext.parts, view, state, people };
