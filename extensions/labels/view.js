const ext = oc.extension();
const { xml, INK, View, CHARS, COLOURS, FRIENDS, kept, lower, personOf, groupOf, labelOf, put, addPerson, removePerson, putGroup, addGroup, removeGroup, friends, picking, pickUser, stopPicking } = ext.parts;
const { about, container, picture, field, action, menu, table, CARD } = xml;

const TOP = CARD + 8;
const EDIT = TOP + 32;
const LIST = EDIT + 32;
const VIEWS = [["people", "Labels"], ["room", "In this room"], ["groups", "Groups"]];

// `picked` is the key of a person, the name of somebody in the room, or the id of a group.
const state = ext.state({ view: "people", find: "", picked: {} });
let filled = null;

const users = () => (ext.game.room?.users ?? []).filter(({ kind }) => kind === "user");
const present = (person) => users().find((user) => personOf(user) === person);
const plural = (number, one, more) => `${number} ${number === 1 ? one : more}`;
const members = (group) => kept.people.filter((person) => person.group === group.id).length;
const pick = (key) => (state.picked = { ...state.picked, [state.view]: key });

// Each row of the list: the key that picks it, and the person, the user or the group it stands for.
const rowsOf = {
  people: () => kept.people.map((person) => ({ key: person.key, name: person.name, person, user: present(person) })).sort((a, b) => a.name.localeCompare(b.name)),
  room: () => users().map((user) => ({ key: user.name, name: user.name, person: personOf(user), user })),
  groups: () => kept.groups.map((group) => ({ key: group.id, name: group.name, group })),
};
const rows = () => rowsOf[state.view]().filter(({ name }) => lower(name).includes(lower(state.find)));
const selected = () => {
  const list = rows();
  return list.find(({ key }) => key === state.picked[state.view]) ?? list[0];
};
// What the label and colour fields show and change.
const sourceOf = (row) => row?.group ?? (row?.person && (groupOf(row.person.group) ?? row.person));
// Writing a label of their own takes somebody out of their group.
function edit(changes) {
  const row = selected();
  const source = sourceOf(row);
  if (!source) return;
  if (row.group) putGroup(row.group, changes);
  else put(row.person, { text: source.text, colour: source.colour, ...changes, group: "" });
}

const labelled = (row) => (row.group ? row.group : row.user ? labelOf(row.user, friends.names) : sourceOf(row));
const choose = (user) => {
  const person = personOf(user) ?? addPerson(user);
  Object.assign(state, { view: "people", find: "" });
  pick(person.key);
  view.fill("find", "");
  view.show("find_hint", true);
  view.open();
};
const pickButton = () => (picking.on ? ["Stop", stopPicking] : ["Pick in room", () => pickUser(choose)]);

function add() {
  const name = view.valueOf("find").trim();
  if (!name) return ext.ui.toast("Write a name first.");
  const found = state.view === "groups" ? addGroup(name) : addPerson(users().find((user) => lower(user.name) === lower(name)) ?? { name });
  if (state.view === "room") state.view = "people";
  pick(state.view === "groups" ? found.id : found.key);
  view.fill("find", "");
  view.show("find_hint", true);
  state.find = "";
}
async function removeFrom(group) {
  const count = members(group);
  if (!count || (await ext.ui.confirm(`Remove ${group.name}? ${plural(count, "person keeps", "people keep")} a label of their own.`, { yes: "Remove" }))) removeGroup(group);
}

function cardOf(row) {
  if (!row) return { title: { people: "Nobody has a label", room: "Nobody here", groups: "No group found" }[state.view], status: picking.on ? "Click somebody in the room" : "", buttons: [pickButton()] };
  const label = labelled(row);
  const tone = label?.colour ?? INK.grey;
  if (row.group) {
    const friend = row.group.id === FRIENDS;
    return {
      title: row.name, status: row.group.text || "No label", tone, from: row.group.on ? "Shown" : "Hidden",
      counts: friend ? `${plural(friends.names.size, "friend", "friends")} in your list` : plural(members(row.group), "person", "people"),
      buttons: [[row.group.on ? "Hide" : "Show", () => putGroup(row.group, { on: !row.group.on })], !friend && ["Remove", () => removeFrom(row.group)]].filter(Boolean),
    };
  }
  return {
    figure: row.user?.figure ?? row.person?.figure, title: row.name, from: row.user ? "In this room" : "Not here",
    status: picking.on ? "Click somebody in the room" : (label?.text ?? "No label"), tone: picking.on ? INK.amber : tone,
    buttons: [pickButton(), row.person ? ["Remove", () => removePerson(row.person)] : ["Add", () => addPerson(row.user)]],
  };
}

const groupChoices = () => [["", "Own label"], ...kept.groups.filter(({ id }) => id !== FRIENDS).map(({ id, name }) => [id, name])];
const page = {
  xml: (w, h) =>
    about(0, 0, w, "who", "avatar") + picture(10, 10, 72, 106, "who_icon") +
    field(0, TOP, w - 250, "find", "Name") + action(w - 242, TOP - 1, 82, "add", "Add", "", 26) + menu(w - 152, TOP, 152, "view") +
    container(0, EDIT, w - 308, 24, "text_box", field(0, 0, w - 308, "text", "Label")) + menu(w - 300, EDIT, 144, "colour") + menu(w - 148, EDIT, 148, "group") +
    table(0, LIST, w, h - LIST, "list"),
  setUp(view) {
    filled = null;
    view.menu("view", VIEWS, { get: () => state.view, set: (value) => (state.view = value) });
    view.menu("colour", COLOURS, { get: () => sourceOf(selected())?.colour, set: (colour) => edit({ colour }) });
    view.menu("group", groupChoices, { get: () => selected()?.person?.group, set: (group) => put(selected().person, { group }) });
    view.typed("find", (words) => (state.find = words));
    view.typed("text", (words) => {
      const source = sourceOf(selected());
      if (filled !== null && source && words !== source.text) edit({ text: words });
    });
    view.find("text").maxChars = CHARS;
    view.onClick("add", add);
    view.table("list", [["Name", ({ name }) => name, 0.3], ["Label", (row) => sourceOf(row)?.text ?? labelled(row)?.text, 0.32], ["Group", ({ person }) => groupOf(person?.group)?.name, 0.24], ["", ({ group, user }) => (group ? (group.on ? "shown" : "hidden") : user ? "here" : ""), 0.14]], ({ key }) => key, ({ key }) => pick(key));
  },
  draw(view) {
    const row = selected();
    view.tables.list.show(rows(), row);
    const card = cardOf(row);
    view.card("who", card);
    // Where there is nobody to draw.
    view.image("who_icon", card.figure ? "" : ext.images["icon.png"]);
    const source = sourceOf(row);
    for (const name of ["colour", "text_box"]) view.show(name, Boolean(source));
    view.show("group", Boolean(row?.person));
    const key = `${state.view} ${row?.key}`;
    if (filled === key && view.valueOf("text") === (source?.text ?? "")) return;
    filled = null;
    view.fill("text", source?.text ?? "");
    view.show("text_hint", !source?.text);
    filled = key;
  },
};

const view = new View({
  id: "labels", title: "Labels", command: ":labels",
  pages: { list: page },
  head: () => ["Labels", picking.on ? "Click somebody in the room" : plural(kept.people.length, "person", "people")],
  watch: [state, kept, picking, ext.game],
  onOpen: () => (filled = null),
});
ext.parts = { ...ext.parts, view };
