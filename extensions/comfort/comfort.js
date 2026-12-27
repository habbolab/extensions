const ext = oc.extension();
const { xml, View, options, always, entryOf, hide, show, furni, showFurni } = ext.parts;
const { heading, checkbox, table, field, action, card } = xml;

const state = ext.state({ find: "", person: "", item: "" });
const KINDS = { user: "Habbo", pet: "Pet", bot: "Bot" };
const SHORTCUTS = [
  ["Arrow keys", "Walk", "arrows"],
  ["W, A, S and D", "Walk", "letters"],
  ["Alt + click a tile", "Turn to it", "turn"],
  ["Alt + click somebody", "Click them anyway", "through"],
  ["Alt + Shift + click furni", "Hide it", "furni"],
];
const TITLES = { people: "People", quiet: "Quiet", walking: "Walking", look: "Look" };

// Checkboxes in a white card, in columns, named after the option they switch.
const switches = (y, w, columns, rows) =>
  card(0, y, w, 14 + rows.length / columns * 26, "", rows.map(([key, caption], at) =>
    key ? checkbox(10 + (at % columns) * Math.floor((w - 20) / columns), 9 + Math.floor(at / columns) * 26, Math.floor((w - 20) / columns) - 6, key, caption) : "").join(""));
const bind = (view, ...keys) => keys.forEach((key) => view.box(key, options.ref(key)));

const keyOf = ({ id, name, kind }) => `${kind} ${id || name.toLowerCase()}`;
const people = () => {
  const me = ext.game.me?.id;
  const here = (ext.game.room?.users ?? []).filter(({ id, kind }) => kind !== "user" || id !== me);
  const away = always.filter((entry) => !here.some((user) => entryOf(user) === entry));
  const word = state.find.trim().toLowerCase();
  return [...here.map((user) => ({ ...user, here: true })), ...away]
    .filter(({ name }) => name.toLowerCase().includes(word))
    .sort((a, b) => Boolean(entryOf(b)) - Boolean(entryOf(a)) || a.name.localeCompare(b.name));
};
const chosenPerson = () => people().find((person) => keyOf(person) === state.person) ?? null;
const switchPerson = () => {
  const person = chosenPerson() ?? (state.find.trim() && people().find(({ name }) => name.toLowerCase() === state.find.trim().toLowerCase())) ?? null;
  if (person) return entryOf(person) ? show(person) : hide(person);
  if (state.find.trim()) hide({ name: state.find });
};

const peoplePage = {
  xml: (w, h) =>
    heading(2, 0, "Clicks") + switches(20, w, 2, [["through", "Click through people"], ["still", "Do not turn to who you click"]]) +
    heading(2, 70, "Hide") + switches(90, w, 3, [["users", "Everybody"], ["pets", "Pets"], ["bots", "Bots"]]) +
    heading(2, 140, "Always hidden") + field(0, 160, w - 128, "find", "Name") + action(w - 120, 159, 120, "hide", "Hide", "green", 26) +
    table(0, 192, w, h - 192, "people"),
  setUp(view) {
    bind(view, "through", "still", "users", "pets", "bots");
    view.typed("find", (word) => Object.assign(state, { find: word, person: "" }));
    view.onClick("hide", switchPerson);
    view.table("people", [["Name", ({ name }) => name, 0.4], ["What", ({ kind }) => KINDS[kind], 0.18], ["Where", ({ here }) => (here ? "In this room" : ""), 0.22], ["", (person) => (entryOf(person) ? "Hidden" : ""), 0.2]], keyOf, (person) => (state.person = keyOf(person)));
  },
  draw(view) {
    const chosen = chosenPerson();
    view.tables.people.show(people(), chosen);
    view.write("hide", chosen && entryOf(chosen) ? "Show again" : "Hide");
  },
};

const QUIET = ["mail", "respect", "handItems", "gifts", "wiredChat", "petChat", "botChat", "typing", "drop"];
const quietPage = {
  xml: (w) =>
    heading(2, 0, "Notices") + switches(20, w, 2, [["mail", "No minimail count"], ["respect", "No respect"], ["handItems", "No hand items"], ["gifts", "No club gifts"]]) +
    heading(2, 96, "Hide the chat of") + switches(116, w, 3, [["wiredChat", "Wired"], ["petChat", "Pets"], ["botChat", "Bots"]]) +
    heading(2, 166, "You") + switches(186, w, 2, [["typing", "No typing bubble"], ["drop", "Drop hand items you get"]]),
  setUp: (view) => bind(view, ...QUIET),
};

const walkingPage = {
  xml: (w, h) =>
    heading(2, 0, "Keys") + switches(20, w, 2, [["arrows", "Walk with the arrow keys"], ["letters", "Walk with W, A, S and D"], ["turn", "Turn with Alt + click"], []]) +
    heading(2, 96, "Shortcuts") + table(0, 116, w, h - 116, "keys"),
  setUp(view) {
    bind(view, "arrows", "letters", "turn");
    view.table("keys", [["Do this", ([keys]) => keys, 0.4], ["What", ([, what]) => what, 0.4], ["", ([, , key]) => (options[key] ? "On" : "Off"), 0.2]], ([keys]) => keys);
  },
  draw: (view) => view.tables.keys.show(SHORTCUTS),
};

const itemKey = ({ id, wall }) => `${wall} ${id}`;
const items = () => furni.toArray().sort((a, b) => (b.room === ext.game.room?.id) - (a.room === ext.game.room?.id) || a.name.localeCompare(b.name));
const chosenItem = () => items().find((item) => itemKey(item) === state.item) ?? items()[0] ?? null;
const lookPage = {
  xml: (w, h) =>
    heading(2, 0, "Look") + switches(20, w, 2, [["behind", "See yourself behind furni"], ["profiles", "Show what a closed profile holds"], ["furni", "Hide furni with Alt + Shift + click"], []]) +
    heading(2, 96, "Hidden furni") + table(0, 116, w, h - 152, "furni_list") +
    action(w - 248, h - 28, 120, "show_all", "Show all", "", 26) + action(w - 120, h - 28, 120, "show_item", "Show again", "green", 26),
  setUp(view) {
    bind(view, "behind", "profiles", "furni");
    view.table("furni_list", [["Furni", ({ name }) => name, 0.5], ["Room", ({ where }) => where, 0.5]], itemKey, (item) => (state.item = itemKey(item)));
    view.onClick("show_item", () => chosenItem() && showFurni(chosenItem()));
    view.onClick("show_all", () => showFurni(() => true));
  },
  draw(view) {
    view.tables.furni_list.show(items(), chosenItem());
    for (const name of ["show_item", "show_all"]) view.show(name, furni.length > 0);
  },
};

const HEADS = {
  people: () => (options.users ? "Everybody hidden" : always.length ? `${always.length} always hidden` : "Nobody hidden"),
  quiet: () => {
    const on = QUIET.filter((key) => options[key]).length;
    return on ? `${on} on` : "Nothing on";
  },
  walking: () => (options.arrows || options.letters ? "With the keyboard" : "With the mouse"),
  look: () => (furni.length ? `${furni.length} furni hidden` : "Nothing hidden"),
};
new View({
  id: "comfort",
  title: "Comfort",
  command: ":comfort",
  sections: Object.entries(TITLES),
  pages: { people: peoplePage, quiet: quietPage, walking: walkingPage, look: lookPage },
  head: (page) => [TITLES[page], HEADS[page]()],
  watch: [options, state, always, furni, ext.game],
});
