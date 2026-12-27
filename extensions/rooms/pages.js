const ext = oc.extension();
const { xml, View, store, here, go, ask, picture, pictures, save, walk, found, look, next, plural, ago, lasted } = ext.parts;
const { CARD } = xml;

const SORTS = [["last", "Last visit"], ["visits", "Most visits"], ["time", "Longest"], ["name", "Name"], ["owner", "Owner"]];
const SOURCES = [["popular", "Popular"], ["highest_score", "Top rated"], ["recommended", "Recommended"], ["with_friends", "With friends"], ["staffpicks", "Staff picks"]];
const under = CARD + 7;
const ROW = under + 32;

const state = ext.state({ find: "", visited: 0, kept: 0, room: 0, spot: "", name: "", words: "" });
const saved = ext.state({ sort: "last", source: "popular" }, { persist: "shown" });

const byId = ({ id }) => id;
const pick = (list, id) => list.find((each) => each.id === id) ?? list[0];
const copy = async (text, what) => {
  await navigator.clipboard.writeText(String(text));
  ext.ui.toast(`Copied ${what}`);
};
const been = (id) => store.room(id);
const went = (id) => (been(id) ? `${plural(been(id).visits, "visit")}, ${lasted(been(id).time)}, ${here.id === id ? "you are here" : `last ${ago(been(id).last)}`}` : "Never visited");
const goTo = (id) => (here.id === id ? null : ["Go there", () => go(id)]);
const showKept = (id) => {
  state.kept = id;
  view.go("kept");
};
const keeping = (room) => (store.isKept(room.id) ? ["Kept", () => showKept(room.id)] : ["Keep", () => store.keep(room)]);
const from = ({ owner }) => (owner ? `by ${owner}` : "");
const cardOf = (room, buttons) => ({ picture: picture({ ...been(room.id), ...room }), title: room.name || `Room ${room.id}`, from: from(room), counts: went(room.id), buttons: buttons.filter(Boolean) });

const visitedPage = {
  xml(w, h) {
    const menu = Math.min(160, Math.floor(w * 0.32));
    return xml.about(0, 0, w, "visited") + xml.field(0, under, w - menu - 7, "find", "Search") + xml.menu(w - menu, under, menu, "sort") + xml.table(0, ROW, w, h - ROW, "visited_table");
  },
  setUp(view) {
    view.typed("find", (words) => (state.find = words));
    view.menu("sort", SORTS, saved.ref("sort"));
    view.table("visited_table", [["Room", ({ id, name }) => name || `Room ${id}`, 0.32], ["Owner", ({ owner }) => owner, 0.16], ["Last visit", ({ id, last }) => (id === here.id ? "now" : ago(last)), 0.22], ["Times", ({ visits }) => visits, 0.11], ["Spent", ({ time }) => lasted(time), 0.19]], byId, ({ id }) => (state.visited = id));
  },
  draw(view) {
    const rows = store.search(state.find, saved.sort);
    const room = pick(rows, state.visited);
    view.tables.visited_table.show(rows, room);
    view.card("visited", room ? { ...cardOf(room, [goTo(room.id), keeping(room), ["Copy number", () => copy(room.id, "the room number")]]), line: `Room ${room.id}` } : { title: state.find ? "Nothing found" : "No rooms yet" });
  },
};

const SMALL = 76;
let noteOf = 0;
const keptPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "kept") + xml.field(0, under, w - 3 * (SMALL + 6), "note", "Note") + [["remove", "Remove"], ["export", "Export"], ["import", "Import"]].map(([name, caption], at) => xml.action(w - (3 - at) * (SMALL + 6) + 6, under - 1, SMALL, name, caption, "", 26)).join("") + xml.table(0, ROW, w, h - ROW, "kept_table"),
  setUp(view) {
    noteOf = 0;
    view.typed("note", (words) => noteOf && store.noted(noteOf, words));
    view.onClick("remove", removeKept);
    view.onClick("export", () => copy(store.write(), plural(store.kept.length, "room")));
    view.onClick("import", () => paste.open());
    view.table("kept_table", [["", ({ at }) => at, 0.07], ["Room", ({ id, name }) => name || `Room ${id}`, 0.35], ["Owner", ({ owner }) => owner, 0.18], ["Note", ({ note }) => note, 0.4]], byId, ({ id, name }) => {
      state.kept = id;
      if (!name) ask(id);
    });
  },
  draw(view) {
    const rows = store.kept.map((room, at) => ({ ...room, at: at + 1 }));
    const room = pick(rows, state.kept);
    if (room) state.kept = room.id;
    view.tables.kept_table.show(rows, room);
    view.show("remove", Boolean(room));
    view.show("export", Boolean(room));
    view.card("kept", room ? { ...cardOf(room, [goTo(room.id), room.at > 1 && ["Move up", () => store.shift(room.id, -1)], room.at < rows.length && ["Move down", () => store.shift(room.id, 1)]]), line: room.note } : { title: "No rooms kept" });
    if (noteOf === (room?.id ?? 0)) return;
    noteOf = 0;
    view.fill("note", room?.note ?? "");
    view.show("note_hint", !room?.note);
    noteOf = room?.id ?? 0;
  },
};
async function removeKept() {
  const room = pick(store.kept, state.kept);
  if (room && (!room.note || (await ext.ui.confirm(`Remove ${store.nameOf(room.id)} and its note?`, { yes: "Remove" })))) store.drop(room.id);
}
const paste = ext.ui.html({ title: "Import rooms", width: 360, height: 236 }, (h, window) => {
  const text = h("textarea", { class: "oc-input oc-grow", rows: 8, style: "width:100%;height:150px;resize:none", placeholder: "Number; name; owner; note" });
  const add = () => {
    ext.ui.toast(`Added ${plural(store.read(text.value), "room")}`);
    text.value = "";
    window.close();
  };
  return h("div", { class: "oc-pad oc-stack" }, text, h("button", { class: "oc-button oc-primary", onclick: add }, "Add"));
});

const spotRoom = () => state.room || here.id;
const spotRooms = () => [[0, here.id ? `This room` : "No room"], ...Object.keys(store.spots).map(Number).filter((id) => id !== here.id).map((id) => [id, store.nameOf(id)])];
const spotsPage = {
  xml(w, h) {
    const third = Math.floor((w - 14 - 100) / 2);
    return xml.about(0, 0, w, "spots") + xml.menu(0, under, third, "room") + xml.field(third + 7, under, third, "name", "Name") + xml.action(w - 100, under - 1, 100, "save", "Save spot", "", 26) + xml.table(0, ROW, w, h - ROW, "spots_table");
  },
  setUp(view) {
    view.menu("room", spotRooms, state.ref("room"));
    view.typed("name", (words) => (state.name = words));
    view.onClick("save", () => {
      if (!state.name.trim()) return ext.ui.toast("Give it a name first");
      save(state.name);
      Object.assign(state, { room: 0, spot: state.name.trim() });
      view.fill("name", "");
    });
    view.table("spots_table", [["Spot", ({ name }) => name, 0.7], ["Tile", ({ x, y }) => `${x}, ${y}`, 0.3]], ({ name }) => name, ({ name }) => (state.spot = name));
  },
  draw(view) {
    const id = spotRoom();
    if (state.room && (state.room === here.id || !store.spots[state.room])) state.room = 0;
    const rows = store.spotsOf(id);
    const spot = rows.find(({ name }) => name === state.spot) ?? rows[0];
    view.tables.spots_table.show(rows, spot);
    view.show("save", Boolean(here.id));
    if (!id) return view.card("spots", { title: "No room" });
    view.card("spots", {
      picture: picture({ id, ...been(id) }), title: spot?.name ?? "No spots yet", from: store.nameOf(id), counts: spot ? `Tile ${spot.x}, ${spot.y}` : "", line: rows.length ? plural(rows.length, "spot") : "",
      buttons: [spot && id === here.id && ["Walk there", () => walk(spot.name)], goTo(id), spot && ["Delete", () => store.unmark(id, spot.name)]].filter(Boolean),
    });
  },
};

const lookPage = {
  xml(w, h) {
    const menu = Math.min(160, Math.floor(w * 0.32));
    return xml.about(0, 0, w, "look") + xml.menu(0, under, menu, "source") + xml.field(menu + 7, under, w - menu - 114, "words", "Search") + xml.action(w - 100, under - 1, 100, "search", "Look", "", 26) + xml.table(0, ROW, w, h - ROW, "look_table");
  },
  setUp(view) {
    view.menu("source", SOURCES, saved.ref("source"));
    view.typed("words", (words) => (state.words = words));
    view.onClick("search", () => look(saved.source, state.words));
    view.table("look_table", [["Room", ({ name }) => name, 0.42], ["Owner", ({ owner }) => owner, 0.24], ["People", ({ people, most }) => `${people} of ${most}`, 0.18], ["Visited", ({ id }) => (been(id) ? "yes" : ""), 0.16]], byId, ({ id }) => (found.id = id));
  },
  draw(view) {
    const room = found.rooms.find(({ id }) => id === found.id);
    view.tables.look_table.show(found.rooms, room);
    if (!room) return view.card("look", { title: found.busy ? "Looking" : found.note || "Not looked yet" });
    view.card("look", { ...cardOf(room, [goTo(room.id), ["Next", () => next()], keeping(room)]), status: `${room.people} of ${room.most} inside`, line: room.about });
  },
};

const facts = ({ id, about }) => [
  ["Room", id], ["Name", about?.name], ["Owner", about?.owner], ["Description", about?.about], ["People", about && `${about.people} of ${about.most}`], ["Group", about?.groupName], ["Group number", about?.group || ""], ["Visits", been(id)?.visits], ["Time spent", lasted(been(id)?.time)], ["First visit", ago(been(id)?.first)],
].filter(([, value]) => value);
const herePage = {
  xml: (w, h) => xml.about(0, 0, w, "here") + xml.table(0, under, w, h - under, "here_table"),
  setUp: (view) => view.table("here_table", [["About", ([name]) => name, 0.3], ["", ([, value]) => value, 0.7]], ([name]) => name),
  draw(view) {
    const { id, about } = here;
    view.tables.here_table.show(id ? facts(here) : []);
    if (!id) return view.card("here", { title: "No room" });
    const room = { ...been(id), ...about, id };
    const group = about?.group;
    view.card("here", { ...cardOf(room, [["Copy room", () => copy(id, "the room number")], group && ["Copy group", () => copy(group, "the group number")], keeping(room)]), status: `Room ${id}`, line: group ? `${about.groupName}, group ${group}` : "" });
  },
};

const HEADS = {
  visited: () => ["Visited", plural(Object.keys(store.rooms).length, "room")],
  kept: () => ["Kept", plural(store.kept.length, "room")],
  spots: () => ["Spots", spotRoom() ? store.nameOf(spotRoom()) : ""],
  look: () => ["Look around", found.busy ? "Looking" : found.rooms.length ? plural(found.rooms.length, "room") : ""],
  here: () => ["This room", here.id ? store.nameOf(here.id) : ""],
};
const view = new View({
  id: "rooms", title: "Rooms", command: ":rooms",
  sections: [["visited", "Visited"], ["kept", "Kept"], ["spots", "Spots"], ["look", "Look around"], ["here", "This room"]],
  pages: { visited: visitedPage, kept: keptPage, spots: spotsPage, look: lookPage, here: herePage },
  head: (page) => HEADS[page](),
  foot: () => (here.id ? [store.nameOf(here.id), `Room ${here.id}`] : ["No room", ""]),
  watch: [state, saved, store.changes, here, pictures, found],
});
const spotsOr = (run) => (name) => {
  if (name.trim()) return run(name);
  view.open();
  view.go("spots");
};
ext.ui.command(":spot", spotsOr(save));
ext.ui.command(":go", spotsOr(walk));
ext.parts = { ...ext.parts, view, state };
