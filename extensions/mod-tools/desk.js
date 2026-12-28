const ext = oc.extension();
const { xml, View, settings, click, muted, banned, roomName, isOwner, may, people, about, canTouch, minutesLeft, order, askBanned, unban } = ext.parts;
const { menu, table, field, action } = xml;

const state = ext.state({ find: "", person: 0, name: "", entry: "" });
const MINUTES = [2, 5, 10].map((count) => [count, `Mute ${count} minutes`]);
const LENGTHS = [["hour", "Ban an hour"], ["day", "Ban a day"], ["forever", "Ban forever"]];
const ACTIONS = ["mute", "kick", "ban"];
const TITLES = { people: "People", banned: "Banned" };

const clickChoices = () => [["", "Normal clicks"], ...ACTIONS.filter(may).map((name) => [name, `Click to ${name}`])];
const has = (word, name) => name.toLowerCase().includes(word.trim().toLowerCase());
const whatOf = (person) => {
  const { staff, owner, rights, friend } = about(person);
  return [staff ? "Staff" : owner ? "Owner" : rights ? "Has rights" : "", friend ? "Friend" : ""].filter(Boolean).join(", ");
};
const leftOf = (person) => {
  const left = minutesLeft(person);
  return left ? `${left} min` : "";
};
const listed = () => people().filter(({ name }) => has(state.find, name)).sort((a, b) => a.name.localeCompare(b.name));

const peoplePage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "person", "avatar") +
    field(0, 136, w - 414, "find", "Search") + menu(w - 406, 136, 142, "minutes") + menu(w - 256, 136, 118, "length") + menu(w - 130, 136, 130, "click") +
    table(0, 168, w, h - 168, "people"),
  setUp(view) {
    view.typed("find", (word) => (state.find = word));
    view.menu("minutes", MINUTES, settings.ref("minutes"));
    view.menu("length", LENGTHS, settings.ref("length"));
    view.menu("click", clickChoices, click.ref("to"));
    view.table("people", [["Name", ({ name }) => name, 0.42], ["", whatOf, 0.36], ["Muted", leftOf, 0.22]], ({ id }) => id, ({ id }) => (state.person = id));
  },
  draw(view) {
    const rows = listed();
    // The buttons stay with one person: when that one leaves, nobody takes the place under the mouse.
    const gone = Boolean(state.person) && !people().some(({ id }) => id === state.person);
    const person = gone ? null : (rows.find(({ id }) => id === state.person) ?? rows[0] ?? null);
    if (person) state.person = person.id;
    view.tables.people.show(rows, person);
    if (!person) return view.card("person", { title: gone ? "Left the room" : state.find ? "Nobody found" : "Nobody else here" });
    const left = leftOf(person);
    const allowed = (name) => canTouch(person) && may(name) && [name[0].toUpperCase() + name.slice(1), () => order(name, person)];
    view.card("person", { figure: person.figure, title: person.name, from: person.motto, status: whatOf(person), counts: left ? `Muted, ${left} left` : "", line: person.group ?? "", buttons: ACTIONS.map(allowed) });
  },
};

const entries = () => [
  ...(isOwner() ? banned.map((entry) => ({ ...entry, what: "Banned" })) : []),
  ...muted.filter(({ room, until }) => room === ext.game.room?.id && until > Date.now()).map((entry) => ({ ...entry, what: "Muted" })),
].filter(({ name }) => has(state.name, name));
const entryKey = ({ id, what }) => `${what} ${id}`;
const chosenBan = () => {
  const bans = entries().filter(({ what }) => what === "Banned");
  return bans.find((entry) => entryKey(entry) === state.entry) ?? (state.entry ? null : bans[0]) ?? null;
};
const bannedPage = {
  xml: (w, h) => field(0, 1, w - 128, "name", "Search") + action(w - 120, 0, 120, "unban", "Unban", "green", 26) + table(0, 34, w, h - 34, "banned"),
  setUp(view) {
    view.typed("name", (word) => Object.assign(state, { name: word, entry: "" }));
    view.onClick("unban", () => chosenBan() && unban(chosenBan()));
    view.table("banned", [["Name", ({ name }) => name, 0.5], ["", ({ what }) => what, 0.25], ["Left", (entry) => (entry.what === "Muted" ? leftOf(entry) : ""), 0.25]], entryKey, (entry) => (state.entry = entryKey(entry)));
  },
  draw(view) {
    const rows = entries();
    view.tables.banned.show(rows, rows.find((entry) => entryKey(entry) === state.entry) ?? chosenBan());
    view.show("unban", isOwner() && Boolean(chosenBan()));
  },
};

const rightsLine = () => {
  if (!ext.game.room) return "You are not in a room";
  const can = ACTIONS.filter(may);
  return can.length ? `You can ${can.join(", ").replace(/, (\w+)$/, " and $1")} here` : "You have no rights here";
};
const HEADS = {
  people: () => (click.to ? `Click somebody to ${click.to} them` : rightsLine()),
  banned: () => (!ext.game.room ? "You are not in a room" : isOwner() ? `${banned.length} banned` : "Only the owner sees who is banned"),
};
const view = new View({
  id: "mod_tools",
  title: "Mod tools",
  command: ":order",
  sections: Object.entries(TITLES),
  pages: { people: peoplePage, banned: bannedPage },
  head: (page) => [TITLES[page], HEADS[page]()],
  foot: () => [ext.game.room ? roomName() : "No room", ext.game.room ? `${people().length} other${people().length === 1 ? "" : "s"}` : ""],
  watch: [state, settings, click, muted, banned, ext.game],
  onOpen: askBanned,
});
view.state.watch((key, page) => key === "page" && page === "banned" && askBanned());
ext.game.on("roomEnter", () => (state.person = 0));
ext.game.on("roomEnter", () => ext.setTimeout(() => view.isOpen && askBanned(), 2000));
ext.setInterval(() => muted.length && view.render(), 10_000);
