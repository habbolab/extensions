const ext = oc.extension();
const { xml, INK, View, store, options, latest, chat, permission, setAway, toggle, wants, here, job, stop, ask, remove, listed, askFirst, ago, clock, lastOf, plural, has, byName } = ext.parts;
const { CARD } = xml;

const SPANS = [[30, "a month"], [90, "3 months"], [180, "6 months"], [365, "a year"], [730, "2 years"], [1095, "3 years"]];
const FILTERS = [["all", "Everybody"], ["online", "Online"], ["offline", "Offline"], ["notes", "With a note"], ["hearts", "Heart"], ["smiles", "Smile"], ["bobbas", "Bobba"]];
const SORTS = [["online", "Online first"], ["name", "Name"], ["last", "Last online"], ["oldest", "Longest away"]];
const WHO = [["all", "Everybody"], ["some", "Some"], ["none", "Nobody"]];

const state = ext.state({ find: "", filter: "all", friend: 0, noteFind: "", noted: 0, noticeFind: "", ticked: {}, removed: 0 });
const saved = ext.state({ sort: "online", days: 365 }, { persist: "shown" });

const pick = (list, id) => list.find((each) => each.id === id) ?? list[0];
const copy = async (text, what) => {
  await navigator.clipboard.writeText(text);
  ext.ui.toast(`Copied ${what}`);
};
const span = () => SPANS.find(([days]) => days === saved.days)[1];
const profile = (id) => ext.packets.send("GetExtendedProfile", id, true);
const follow = (id) => ext.packets.send("FollowFriend", id);
const filters = () => [...FILTERS, ...[...store.categories].filter(([id]) => id > 0).map(([id, name]) => [`category ${id}`, name])];

function cardOf(friend) {
  const { note, room, met, last, hidden } = store.person(friend.id);
  const { online, since } = friend;
  const when = online ? (since ? `Online since ${clock(since)}` : "Online") : last ? `Last online ${ago(last)}` : hidden ? "Last online is hidden" : "Offline";
  return {
    figure: friend.figure, title: friend.name, from: friend.motto, status: when, tone: online ? INK.green : INK.grey,
    counts: friend.room ? `In ${friend.room}` : room ? `Met in ${room}, ${ago(met)}` : "", line: note,
    buttons: [["Message", () => chat(friend.id)], friend.follow && !friend.room && ["Follow", () => follow(friend.id)], ["Profile", () => profile(friend.id)]].filter(Boolean),
  };
}
const nobody = () => (store.live.size ? "Nobody found" : store.changes.loaded ? "No friends yet" : "Not read yet");
const FRIENDS = [["Name", ({ name }) => name, 0.24], ["Online", ({ online }) => (online ? "yes" : ""), 0.13], ["Last online", lastOf, 0.21], ["Room", ({ room }) => room, 0.18], ["Motto", ({ motto }) => motto, 0.24]];
const byId = ({ id }) => id;
const under = CARD + 7;
const ROW = under + 32;

const friendsPage = {
  xml(w, h) {
    const menu = Math.min(150, Math.floor(w * 0.29));
    return xml.about(0, 0, w, "friends", "avatar") + xml.field(0, under, w - 2 * menu - 14, "find", "Search") + xml.menu(w - 2 * menu - 7, under, menu, "filter") + xml.menu(w - menu, under, menu, "sort") + xml.table(0, ROW, w, h - ROW, "friends_table");
  },
  setUp(view) {
    view.typed("find", (words) => (state.find = words));
    view.menu("filter", filters, state.ref("filter"));
    view.menu("sort", SORTS, saved.ref("sort"));
    view.table("friends_table", FRIENDS, byId, ({ id }) => (state.friend = id));
  },
  draw(view) {
    const rows = store.search({ ...state.toJSON(), sort: saved.sort });
    const friend = pick(rows, state.friend);
    view.tables.friends_table.show(rows, friend);
    view.card("friends", friend ? cardOf(friend) : { title: nobody() });
  },
};

const ticked = () => store.idle(saved.days).map(byId).filter((id) => state.ticked[id]);
const cleanPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "clean", "none") + xml.menu(0, under, Math.min(200, w - 206), "days") + xml.action(w - 202, under - 1, 98, "tick", "", "", 26) + xml.action(w - 98, under - 1, 98, "remove", "", "red", 26) + xml.table(0, ROW, w, h - ROW, "clean_table"),
  setUp(view) {
    view.menu("days", SPANS.map(([days, caption]) => [days, `Not online for ${caption}`]), saved.ref("days"));
    view.table("clean_table", [["Name", ({ name }) => name, 0.3], ["Last online", lastOf, 0.24], ["Note", ({ id }) => store.person(id).note, 0.3], ["Remove", ({ id }) => (state.ticked[id] ? "yes" : ""), 0.16]], byId, ({ id }) => !job.kind && (state.ticked = { ...state.ticked, [id]: !state.ticked[id] }));
    view.onClick("tick", () => !job.kind && (state.ticked = ticked().length ? {} : Object.fromEntries(store.idle(saved.days).map(({ id }) => [id, true]))));
    view.onClick("remove", () => removeThese(ticked()));
  },
  draw(view) {
    const rows = store.idle(saved.days).sort((a, b) => store.person(a.id).last - store.person(b.id).last || byName(a, b));
    const ids = ticked();
    const left = store.unasked(saved.days).length;
    const hidden = store.friends().filter(({ id, online }) => !online && store.person(id).hidden).length;
    const doing = { ask: "Asking the hotel", remove: "Removing" }[job.kind];
    view.tables.clean_table.show(rows);
    view.write("tick", ids.length ? "Tick none" : "Tick all");
    view.write("remove", `Remove ${ids.length}`);
    view.show("tick", rows.length > 0 && !doing);
    view.show("remove", ids.length > 0 && !doing);
    view.card("clean", {
      title: plural(rows.length, "friend"),
      from: `Not online for ${span()}`,
      status: doing ? `${doing}, ${job.done} of ${job.total}` : job.note || (left ? `${left.toLocaleString("en")} not asked yet` : store.live.size ? "Everybody is asked" : ""),
      tone: doing || (!left && !job.note) ? INK.green : INK.amber,
      counts: ids.length ? `${ids.length} ticked` : rows.length ? "Nobody ticked" : "",
      line: hidden ? `${hidden} hide when they were online` : "",
      buttons: doing ? [["Stop", () => stop()]] : left ? [["Ask the hotel", () => ask(saved.days)]] : [],
    });
  },
};
async function removeThese(ids) {
  const { days } = saved;
  if (await askFirst(ids.length, span())) await remove(ids, days);
}

const noticesPage = {
  xml(w, h) {
    const menu = Math.min(160, Math.floor(w * 0.33));
    const box = Math.floor((w - menu - 14) / 2);
    const side = Math.floor((w - 10) / 2);
    const top = 88;
    return xml.menu(0, 0, menu, "who") + xml.checkbox(menu + 14, 2, box, "on", "Comes online") + xml.checkbox(menu + 14 + box, 2, box, "off", "Goes offline") +
      xml.checkbox(0, 30, 280, "away", "Whispers and messages in the background") + xml.line(0, 31, w, "away_state", { ink: INK.amber }) +
      xml.field(0, 58, side, "notice_find", "Search") + xml.heading(w - side + 4, 62, "Latest") + xml.table(0, top, side, h - top, "notice_table") + xml.table(w - side, top, side, h - top, "latest_table");
  },
  setUp(view) {
    view.menu("who", WHO, options.ref("who"));
    view.box("on", options.ref("on"));
    view.box("off", options.ref("off"));
    view.box("away", { get: () => options.away && permission() === "granted", set: setAway });
    view.typed("notice_find", (words) => (state.noticeFind = words));
    view.table("notice_table", [["Friend", ({ name }) => name, 0.72], ["Notice", ({ id }) => (wants(id) ? "yes" : ""), 0.28]], byId, ({ id }) => toggle(id));
    view.table("latest_table", [["Time", ({ at }) => clock(at), 0.3], ["Friend", ({ name }) => name, 0.36], ["", ({ what }) => what, 0.34]], ({ at, name }) => `${at} ${name}`);
  },
  draw(view) {
    view.tables.notice_table.show(store.search({ find: state.noticeFind }));
    view.tables.latest_table.show(latest.toArray().reverse());
    view.write("away_state", { denied: "Blocked in the browser", missing: "Not in this browser" }[permission()] ?? "");
    view.find("away_state").x = view.w - view.find("away_state").width;
  },
};

let noteOf = null;
const withNotes = () => {
  const gone = Object.entries(store.people).filter(([id, { note }]) => note && !store.live.has(Number(id))).map(([id, { name }]) => ({ id: Number(id), name: name ?? id, motto: "", gone: true }));
  const noted = ({ id }) => Boolean(store.person(id).note);
  return [...store.friends(), ...gone].filter(({ id, name }) => has(state.noteFind, name, store.person(id).note)).sort((a, b) => noted(b) - noted(a) || byName(a, b));
};
const notesPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "notes", "avatar") + xml.field(0, under, Math.floor(w * 0.34), "note_find", "Search") + xml.field(Math.floor(w * 0.34) + 7, under, w - Math.floor(w * 0.34) - 7, "note", "Note") + xml.table(0, ROW, w, h - ROW, "notes_table"),
  setUp(view) {
    noteOf = null;
    view.typed("note_find", (words) => (state.noteFind = words));
    view.typed("note", (words) => {
      if (!noteOf || words === (store.person(noteOf).note ?? "")) return;
      store.touch(noteOf, { note: words });
      store.save();
    });
    view.table("notes_table", [["Name", ({ name }) => name, 0.34], ["Note", ({ id }) => store.person(id).note, 0.66]], byId, ({ id }) => (state.noted = id));
  },
  draw(view) {
    const rows = withNotes();
    const friend = pick(rows, state.noted);
    if (friend) state.noted = friend.id;
    view.tables.notes_table.show(rows, friend);
    view.card("notes", !friend ? { title: nobody() } : friend.gone ? { title: friend.name, status: "No friend any more", tone: INK.grey, line: store.person(friend.id).note, buttons: [["Profile", () => profile(friend.id)]] } : cardOf(friend));
    if (noteOf === (friend?.id ?? 0)) return;
    noteOf = 0;
    view.fill("note", (friend && store.person(friend.id).note) ?? "");
    view.show("note_hint", !(friend && store.person(friend.id).note));
    noteOf = friend?.id ?? 0;
  },
};

const removedPage = {
  xml: (w, h) => xml.about(0, 0, w, "removed", "none") + xml.table(0, under, w, h - under, "removed_table"),
  setUp: (view) => view.table("removed_table", [["Name", ({ name }) => name, 0.28], ["Last online", ({ last }) => ago(last), 0.22], ["Removed", ({ at }) => ago(at), 0.22], ["Note", ({ note }) => note, 0.28]], ({ id, at }) => `${id} ${at}`, ({ id }) => (state.removed = id)),
  draw(view) {
    const rows = store.removed;
    const one = pick(rows, state.removed);
    view.tables.removed_table.show(rows, one);
    view.card("removed", {
      title: rows.length ? `${plural(rows.length, "friend")} removed` : "Nobody removed", from: one?.name, line: one?.note,
      buttons: rows.length ? [["Copy", () => copy(listed(rows), plural(rows.length, "name"))], ["Profile", () => profile(one.id)], ["Clear", clear]] : [],
    });
  },
};
async function clear() {
  if (await ext.ui.confirm(`Clear the list of ${plural(store.removed.length, "removed friend")}?`, { yes: "Clear" })) store.clearRemoved();
}

const HEADS = {
  friends: () => ["Friends", store.live.size ? `${plural(store.live.size, "friend")}, ${store.friends().filter(({ online }) => online).length} online` : nobody()],
  clean: () => ["Clean up", job.kind ? `${job.done} of ${job.total}` : plural(store.live.size, "friend")],
  notices: () => ["Notices", options.who === "all" ? "Everybody" : options.who === "none" ? "Nobody" : plural(store.friends().filter(({ id }) => wants(id)).length, "friend")],
  notes: () => ["Notes", plural(Object.values(store.people).filter(({ note }) => note).length, "note")],
  removed: () => ["Removed", plural(store.removed.length, "friend")],
};
const view = new View({
  id: "friends", title: "Friends", command: ":friends",
  sections: [["friends", "Friends"], ["clean", "Clean up"], ["notices", "Notices"], ["notes", "Notes"], ["removed", "Removed"]],
  pages: { friends: friendsPage, clean: cleanPage, notices: noticesPage, notes: notesPage, removed: removedPage },
  head: (page) => HEADS[page](),
  foot: () => [ext.game.me?.name ?? "", here.name || "No room"],
  watch: [state, saved, store.changes, options, latest, job],
});
ext.setInterval(() => view.render(), 30_000);
ext.parts = { ...ext.parts, view, state };
