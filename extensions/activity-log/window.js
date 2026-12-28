const ext = oc.extension();
const { store, record, GROUPS, TYPES, groupOf, labelOf, parse, dateOf, timeOf, ago, lasted, line, csv } = ext.parts;
const { node, variable, background, container, label, action, field, card, well, banner, sidebar } = ext.ui.xml;

const PAGE = 300;
const MOST = 3000;
const TOP = 50;
const W = Math.max(640, Math.min(760, innerWidth - 10));
const H = Math.max(520, Math.min(600, innerHeight - 90));
const PAGE_W = W - 179;
const PAGE_H = H - 144;
const CARD = 128;
const LIST = CARD + 40;
const BARS = 80;
const BOXES = 12;
const TABS = [["log", "Log"], ["people", "People"], ["rooms", "Rooms"], ["messages", "Messages"], ["statistics", "Statistics"], ["options", "Options"]];
const KINDS = { user: "Habbo", bot: "Bot", pet: "Pet" };
const SORTS = {
  last: ["Last seen", (a, b) => (b.last ?? 0) - (a.last ?? 0)],
  visits: ["Seen most", (a, b) => (b.visits ?? 0) - (a.visits ?? 0)],
  chats: ["Talks most", (a, b) => (b.chats ?? 0) - (a.chats ?? 0)],
  time: ["Longest together", (a, b) => (b.time ?? 0) - (a.time ?? 0)],
  name: ["Name", (a, b) => String(a.name).localeCompare(b.name)],
};
const SPANS = [["7", "Last 7 days"], ["30", "Last 30 days"], ["0", "Everything"]];
// The launcher has no place to save a file to.
const SAVES = !globalThis.openclientLaunch;

const state = ext.state({ tab: "log", more: "", query: "", find: "", group: "", event: null, account: "", person: "", look: 0, sort: "last", room: 0, peer: 0, span: "7", ranking: "chats", kind: "rooms", alert: "" });
const saved = ext.state({ format: "Text" }, { persist: true });
const seen = { people: new Map(), rooms: new Map(), days: new Map() };
let accounts = [];
let win = null;

const looksAt = () => state.account || store.account?.id || "";
const isLive = () => looksAt() === store.account?.id;
const roomOf = (id) => (id ? (seen.rooms.get(id)?.name ?? `Room ${id}`) : "");
const isPlayer = (person) => isLive() && person.id === `user:${store.account.user}`;
const others = () => [...seen.people.values()].filter((person) => !isPlayer(person));
const numberOf = (person) => Number(person.id.split(":")[1]);
const count = (number) => (number ?? 0).toLocaleString("en");
const many = (number, word) => `${count(number)} ${word}${number === 1 ? "" : "s"}`;
const sum = (list) => list.reduce((total, value) => total + value, 0);
const has = (word, ...texts) => texts.some((text) => String(text ?? "").toLowerCase().includes(word.trim().toLowerCase()));
const whenOf = (at) => (dateOf(at) === dateOf(Date.now()) ? timeOf(at) : `${dateOf(at).slice(5)} ${timeOf(at).slice(0, 5)}`);
const dayOf = (at) => at && `${new Date(at).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}, ${ago(at)}`;
const whoOf = ({ type, own, name }) => (!own ? (name ?? "") : type === "message" ? `You to ${name}` : type === "place" || type === "pickup" || !name ? "You" : `${name} (you)`);
const textOf = ({ text, data }) => [text, data?.time && lasted(data.time), data?.to && `to ${data.to}`].filter(Boolean).join(", ");
const keys = new WeakMap();
let lastKey = 0;
const keyOf = (event) => keys.get(event) ?? keys.set(event, ++lastKey).get(event);

async function look() {
  accounts = (await store.accounts()).sort((a, b) => (b.last ?? 0) - (a.last ?? 0));
  const id = looksAt();
  Object.assign(seen, id ? await store.tablesOf(id) : { people: new Map(), rooms: new Map(), days: new Map() });
  follow();
  render();
}

// A list of events that reads on when it is scrolled down, and takes in what happens meanwhile.
function feed(optionsOf) {
  const list = { rows: [], more: false, busy: false, turn: 0, key: null };
  const read = async (before) => {
    const options = optionsOf();
    const turn = ++list.turn;
    if (!options || !looksAt()) return Object.assign(list, { rows: [], more: false, busy: false }), render();
    list.busy = true;
    const found = await store.read(looksAt(), { limit: PAGE, ...options, before: Math.min(before ?? Infinity, options.before ?? Infinity), stop: () => turn !== list.turn });
    if (turn !== list.turn) return;
    Object.assign(list, { rows: before ? [...list.rows, ...found.rows] : found.rows, more: found.more, busy: false });
    render();
  };
  const run = (before) => read(before).catch((error) => ext.fail(error, "reading the log"));
  return Object.assign(list, {
    follow(key) {
      if (key === list.key) return;
      list.key = key;
      run();
    },
    next: () => list.more && !list.busy && run(list.rows.at(-1).at),
    again: () => list.key !== null && run(),
    take(events) {
      const options = list.key !== null && isLive() && optionsOf();
      if (!options) return;
      const { test = () => true, peer } = options;
      const fresh = events.filter((event) => (!peer || event.peer === peer) && test(event));
      if (!fresh.length) return;
      const rows = [...fresh, ...list.rows].sort((a, b) => b.at - a.at);
      Object.assign(list, { rows: rows.slice(0, MOST), more: list.more || rows.length > MOST });
      render();
    },
  });
}

const wanted = () => {
  const { from, to, matches } = parse(state.query);
  const { group } = state;
  return { after: from, before: to, test: (event) => (!group || groupOf(event.type) === group) && matches(event, roomOf(event.room)) };
};
const feeds = {
  log: feed(wanted),
  chat: feed(() => state.peer && { peer: state.peer }),
};
const follow = () => {
  feeds.log.follow(JSON.stringify([looksAt(), state.query, state.group]));
  feeds.chat.follow(`${looksAt()} ${state.peer}`);
};
const again = () => Object.values(feeds).forEach((each) => each.again());

let typing = null;
state.watch(() => {
  typing?.();
  typing = ext.setTimeout(follow, 150);
  render();
});
let arrived = [];
let frame = 0;
store.watch((events) => {
  if (!win?.isOpen) return;
  if (!events.length) {
    look();
    again();
    return;
  }
  arrived.push(...events);
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    const events = arrived;
    arrived = [];
    for (const each of Object.values(feeds)) each.take(events);
    render();
  });
});

const go = (tab, changes) => Object.assign(state, { tab, more: "", find: "" }, changes);
const showPerson = (id) => Object.assign(state, { person: id, look: 0, more: "person" });
const showRoom = (id) => Object.assign(state, { room: id, more: "room" });
const showLog = (query) => go("log", { query, group: "", event: null });

const everything = async () => (await store.read(looksAt(), { ...wanted(), limit: Infinity })).rows.reverse();
const EXPORTS = {
  Text: ["txt", (events) => events.map((event) => line(event, roomOf(event.room))).join("\n")],
  CSV: ["csv", (events) => csv(events, roomOf)],
  JSON: ["json", (events) => JSON.stringify({ account: looksAt(), events, people: [...seen.people.values()], rooms: [...seen.rooms.values()] }, null, 1)],
};
async function save() {
  const [ending, write] = EXPORTS[saved.format];
  const events = await everything();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([write(events)], { type: "text/plain" }));
  link.download = `activity-log-${dateOf(Date.now())}.${ending}`;
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
async function copy() {
  const events = await everything();
  await navigator.clipboard.writeText(EXPORTS.Text[1](events));
  ext.ui.toast(`Copied ${count(events.length)} events`);
}
const doing = (work) => () => work().catch((error) => ext.fail(error, "exporting the log"));

const watches = (name) => record.state.alerts.some(({ kind, text }) => kind === "person" && text.toLowerCase() === name?.toLowerCase());
const setAlert = (kind, text, on) => {
  const rest = record.state.alerts.filter((alert) => alert.kind !== kind || alert.text.toLowerCase() !== text.toLowerCase());
  record.state.alerts = on ? [...rest, { kind, text }] : rest;
};
async function erase() {
  const id = looksAt();
  if (!id || !(await ext.ui.confirm("Everything of this account in the log is erased.", { title: "Erase the log", yes: "Erase", no: "Cancel" }))) return;
  await store.forget(id);
  if (id !== store.account?.id) state.account = "";
}


const DARK = "222222";
const GREY = "777777";
const GREEN = "3f9b4c";
const { find, setText, show, tint, onClick, onChange, valueOf, fill, check } = ext.ui.controls(() => win?.element);

const line17 = (x, y, w, name, tone = GREY, bold = false) => label(x, y, w, 17, "", name, { tint: tone, style: bold ? "u_bold" : "" });
const small = (x, y, text) => label(x, y, 200, 17, text, "", { tint: "666666", style: "u_bold" });
const menu = (x, y, w, name) => node("dropmenu", { x, y, width: w, height: 24, params: 177, style: 3, name });
const FACE = [72, 106];
const avatar = (name) => node("widget", { x: 0, y: 0, width: 90, height: 130, params: 16, style: 0, name }, "", variable("widget_type", "avatar_image", "String"));
const checkbox = (x, y, name, text, w) =>
  container(x, y, w, 22, `${name}_row`,
    node("checkbox", { x: 0, y: 1, width: 20, height: 20, params: 17, style: 3, name }) +
    node("region", { x: 22, y: 0, width: w - 22, height: 22, params: 17, style: 0, name: `${name}_label`, treshold: 0 }, label(0, 1, w - 22, 17, text, `${name}_text`, { tint: "333333" })));
const listed = (y, name, w = PAGE_W, x = 0, h = PAGE_H - y) => well(x, y, w, h, `${name}_well`, container(4, 4, w - 8, h - 8, name));
const page = (name, content) => container(0, 0, PAGE_W, PAGE_H, `page_${name}`, content, { visible: "false" });
const about = (name) =>
  card(0, 0, PAGE_W, CARD, `${name}_card`,
    background(10, 10, ...FACE, "ffe9e9e1", "", avatar(`${name}_face`)) +
    label(94, 10, PAGE_W - 220, 22, "", `${name}_name`, { tint: DARK, style: "u_bold", size: 16 }) +
    line17(94, 34, PAGE_W - 220, `${name}_motto`) +
    line17(94, 53, PAGE_W - 220, `${name}_status`, GREEN, true) +
    line17(94, 74, PAGE_W - 106, `${name}_counts`, "333333") +
    line17(94, 94, PAGE_W - 106, `${name}_line`) +
    action(PAGE_W - 112, 10, 100, `${name}_first`, "", "green", 30) +
    action(PAGE_W - 112, 44, 100, `${name}_second`, "", "", 28));
const chart = (x, w, name, title) =>
  card(x, 32, w, 128, `${name}_card`, label(10, 6, 150, 17, title, "", { tint: DARK, style: "u_bold" }) + container(8, 26, w - 18, BARS, name) + line17(10, 108, w - 20, `${name}_text`));

const layout = () =>
  `<layout name="activity_log" width="${W}" height="${H}"><window>${node(
    "frame", { x: 90, y: 30, width: W, height: H, params: 1073774593, style: 3, name: "activity_log", caption: "Activity log", color: "0xff418db0" },
    banner(W) +
    sidebar(8, 98, 150, PAGE_H, TABS,
      background(8, PAGE_H - 56, 134, 1, "ffb4b4ae") +
      label(10, PAGE_H - 46, 130, 17, "", "me_name", { tint: "666666", style: "u_bold" }) +
      line17(10, PAGE_H - 28, 130, "me_text", "888888")) +
    container(166, 98, PAGE_W, PAGE_H, "pages",
      page("top", about("top") +
        container(0, CARD + 8, PAGE_W, 24, "tools_log",
          field(0, 0, PAGE_W - (SAVES ? 304 : 232), "query", "Search") + menu(PAGE_W - (SAVES ? 296 : 224), 0, 150, "group") + action(PAGE_W - (SAVES ? 138 : 66), 0, 66, "copy", "Copy", "", 24) + (SAVES ? action(PAGE_W - 66, 0, 66, "save", "Save", "", 24) : "")) +
        container(0, CARD + 8, PAGE_W, 24, "tools_find", field(0, 0, PAGE_W - 158, "find", "Search") + menu(PAGE_W - 150, 0, 150, "sort")) +
        listed(LIST, "log") + listed(LIST, "people") + listed(LIST, "rooms") +
        listed(LIST, "messages", 190) + listed(LIST, "chat", PAGE_W - 198, 198)) +
      page("more",
        action(0, 0, 90, "back", "Back") + line17(100, 4, 300, "more_where", "999999") +
        container(0, 32, PAGE_W, CARD, "", about("more")) +
        listed(CARD + 40, "facts", PAGE_W, 0, PAGE_H - CARD - 74) +
        field(0, PAGE_H - 25, PAGE_W - 220, "note", "Note") + action(PAGE_W - 212, PAGE_H - 26, 110, "look", "") + action(PAGE_W - 96, PAGE_H - 26, 96, "copy_name", "Copy name")) +
      page("statistics",
        label(2, 4, PAGE_W - 160, 17, "", "totals", { tint: "333333" }) + menu(PAGE_W - 150, 0, 150, "span") +
        chart(0, Math.floor(PAGE_W / 2) - 4, "hours", "Hours of the day") + chart(Math.floor(PAGE_W / 2) + 4, Math.ceil(PAGE_W / 2) - 4, "days", "Days") +
        menu(0, 168, 200, "ranking") + listed(200, "ranked")) +
      page("options",
        small(2, 0, "Account") + menu(0, 20, 280, "account") + (SAVES ? small(292, 0, "Save as") + menu(290, 20, 140, "format") : "") +
        small(2, 56, "Remember") +
        card(0, 76, PAGE_W, 122, "", checkbox(10, 9, "record", "Record what happens", 200) + menu(PAGE_W - 162, 8, 150, "kind") +
          Array.from({ length: BOXES }, (_, at) => checkbox(10 + (at % 4) * Math.floor((PAGE_W - 20) / 4), 42 + Math.floor(at / 4) * 24, `box${at}`, "", 132)).join("")) +
        small(2, 208, "Alerts") + listed(228, "alerts", PAGE_W, 0, PAGE_H - 298) +
        field(0, PAGE_H - 62, PAGE_W - 366, "word", "Word or name") + action(PAGE_W - 358, PAGE_H - 63, 120, "add_word", "When it is said") + action(PAGE_W - 232, PAGE_H - 63, 140, "add_person", "When they show up") + action(PAGE_W - 86, PAGE_H - 63, 86, "remove", "Remove") +
        action(PAGE_W - 210, PAGE_H - 28, 210, "erase", "Erase the log of this account", "red", 28))))}</window></layout>`;

const pen = document.createElement("canvas").getContext("2d");
const cut = (text, width, font = "12px") => {
  pen.font = `${font} Ubuntu, sans-serif`;
  const plain = String(text ?? "").replace(/\s+/g, " ").slice(0, 200);
  if (pen.measureText(plain).width * 1.05 <= width) return plain;
  let end = plain.length;
  while (end && pen.measureText(`${plain.slice(0, end)}...`).width * 1.05 > width) end--;
  return `${plain.slice(0, end).trimEnd()}...`;
};

// The client's own table, drawn again only when what it shows is something else.
class Table {
  constructor(name, columns, keyOf, pick) {
    this.columns = columns;
    this.keyOf = keyOf;
    this.view = ext.ui.tableView(find(name), columns.map(([text, , width], at) => [String(at), text, width]), Boolean(pick));
    this.view.onRowSelectedCallback = ext.guard((row) => row && !this.busy && pick?.(row.data.item), `a row of ${name}`);
  }
  get scroll() {
    return this.view.tableItems?.scrollV ?? 0;
  }
  show(items, chosen = null) {
    this.busy = true;
    const rows = items.map((item) => {
      const cells = this.columns.map(([, read]) => String(read(item) ?? ""));
      return new ext.ui.Row({ key: this.keyOf(item), item }, (at) => cells[at], cells.join("\u0001"));
    });
    const drawn = rows.map((row) => `${row.identifier} ${row._shown}`).join("\n");
    if (drawn !== this.drawn) this.view.setObjects(rows);
    this.drawn = drawn;
    const key = chosen && String(this.keyOf(chosen));
    if ((this.view.selected?.identifier ?? null) !== key) this.view.trySelect(rows.find((row) => row.identifier === key) ?? null);
    this.busy = false;
  }
  // Reads on near the end, and holds still while somebody has scrolled down.
  follow(feed, chosen) {
    if (this.scroll > 0.95) feed.next();
    const from = this.scroll > 0 ? Math.max(0, feed.rows.indexOf(this.first)) : 0;
    this.first = feed.rows[from];
    this.show(from ? feed.rows.slice(from) : feed.rows, chosen);
  }
}
class Menu {
  constructor(name, choices, get, set) {
    Object.assign(this, { name, choices, get });
    find(name)?.addEventListener(oc.class("WindowEvent").WINDOW_EVENT_SELECTED, ext.guard(() => {
      const picked = choices()[find(name).selection]?.[0];
      if (!this.busy && picked !== undefined && picked !== get()) set(picked);
    }, `the ${name} menu`));
  }
  show() {
    const menu = find(this.name);
    if (!menu) return;
    this.busy = true;
    const choices = this.choices();
    const texts = choices.map(([, text]) => text);
    if (texts.join("\n") !== this.drawn) menu.populate(texts);
    this.drawn = texts.join("\n");
    const at = choices.findIndex(([value]) => value === this.get());
    if (at >= 0 && menu.selection !== at) menu.selection = at;
    this.busy = false;
  }
}

const agoOf = ({ last }) => (last ? ago(last) : "");
const named = ({ name }) => name ?? "Somebody";
const LISTS = {
  people: () => others().filter(({ name, motto, note }) => has(state.find, name, motto, note)).sort(SORTS[state.sort][1]),
  rooms: () => [...seen.rooms.values()].filter(({ id, name, owner }) => has(state.find, id, name, owner)).sort(SORTS.last[1]),
  messages: () => [...seen.people.values()].filter(({ name, messages }) => messages > 0 && has(state.find, name)).sort(SORTS.last[1]),
};
const daysShown = () => {
  const since = Number(state.span) ? dateOf(Date.now() - (Number(state.span) - 1) * 86_400_000) : "";
  // A day without hours has nothing in it to count.
  return [...seen.days.values()].filter((day) => day.hours && day.id >= since).sort((a, b) => a.id.localeCompare(b.id));
};
const totalsOf = (key) => {
  const all = {};
  for (const day of daysShown()) for (const [name, value] of Object.entries(day[key] ?? {})) all[name] = (all[name] ?? 0) + value;
  return all;
};
const best = (rows, key, text, nameOf, open) => rows.filter((row) => row[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, TOP).map((row) => [nameOf(row), text(row[key]), () => open(row.id)]);
const habbos = () => others().filter(({ kind }) => kind === "user");
const RANKINGS = {
  chats: ["Who talks most", () => best(habbos(), "chats", (chats) => many(chats, "line"), named, showPerson)],
  time: ["Longest together", () => best(habbos(), "time", lasted, named, showPerson)],
  rooms: ["Longest in a room", () => best([...seen.rooms.values()], "time", lasted, ({ id }) => roomOf(id), showRoom)],
  money: ["Won and spent", () => Object.entries(totalsOf("balance")).map(([name, change]) => [name, `${change > 0 ? "+" : ""}${count(change)}`])],
  types: ["What happened", () => Object.entries(totalsOf("types")).sort((a, b) => b[1] - a[1]).map(([type, times]) => [labelOf(type), count(times)])],
};

const several = (text, values = []) => values.filter(Boolean).map((value, at) => [at ? "" : text, value]);
const personFacts = (person) => [
  ["First seen", dayOf(person.first)], ["Last seen", dayOf(person.last)], ["Messages", person.messages > 0 && count(person.messages)], ["Group", person.group], ["Score", person.score > 0 && count(person.score)], ["Number", String(numberOf(person))],
  ...several("Rooms", Object.entries(person.rooms ?? {}).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([id, times]) => `${roomOf(Number(id))}, ${many(times, "time")}`)),
  ...several("Names", person.names), ...several("Mottos", person.mottos),
];
const guestsOf = (room) => others().filter(({ rooms }) => rooms?.[room.id]).sort((a, b) => b.rooms[room.id] - a.rooms[room.id]);
const roomFacts = (room) => [
  ["About", room.about], ["First visit", dayOf(room.first)], ["Last visit", dayOf(room.last)], ["Fits", room.most > 0 && many(room.most, "visitor")], ["Group", room.group], ["Number", String(room.id)],
  ...several("People", guestsOf(room).slice(0, TOP).map((person) => `${named(person)}, ${many(person.rooms[room.id], "time")}`)), ...several("Names", room.names),
];
const looksOf = (person) => [...new Set([person?.figure, ...(person?.figures ?? [])].filter(Boolean))];

const me = () => accounts.find(({ id }) => id === looksAt());
const alerting = (person) => [watches(person.name) ? "Stop alert" : "Alert me", () => setAlert("person", person.name, !watches(person.name))];
const cardOfPerson = (person, first, second) => ({
  figure: person.kind === "pet" ? "" : person.figure,
  name: named(person),
  motto: person.motto,
  status: person.friend ? `Friend${person.online == null ? "" : person.online ? ", online" : ", offline"}` : person.kind === "user" ? "" : KINDS[person.kind],
  counts: `Seen ${many(person.visits, "time")}, ${lasted(person.time ?? 0)} together, ${many(person.chats, "line")}`,
  line: Object.keys(person.rooms ?? {}).slice(0, 4).map((id) => roomOf(Number(id))).join(", "),
  first,
  second,
});
const cardOfRoom = (room, first, second) => ({
  figure: [...seen.people.values()].find(({ name }) => name && name === room.owner)?.figure,
  name: roomOf(room.id),
  motto: room.owner && `by ${room.owner}`,
  counts: `${many(room.visits, "visit")}, ${lasted(room.time ?? 0)}, ${many(guestsOf(room).length, "Habbo")}`,
  line: room.about,
  first,
  second,
});
const cardOfMe = () => {
  const today = seen.days.get(dateOf(Date.now()));
  return { figure: me()?.figure, name: me()?.name ?? "Nobody yet", counts: today?.hours ? `Today ${many(sum(today.hours), "event")}, ${lasted(today.online ?? 0)} online` : "" };
};
const cardOfEvent = (event) => {
  const person = seen.people.get(event.who);
  const room = seen.rooms.get(event.room);
  const line = [timeOf(event.at), labelOf(event.type), textOf(event)].filter(Boolean).join("  ");
  const opened = person ? cardOfPerson(person, ["Profile", () => showPerson(person.id)], alerting(person)) : { ...cardOfMe(), ...(room && { counts: roomOf(room.id), first: ["Room", () => showRoom(room.id)] }) };
  return { ...opened, line };
};
const cards = {
  log: () => (state.event ? cardOfEvent(state.event) : cardOfMe()),
  people: (person) => (person ? cardOfPerson(person, ["Profile", () => showPerson(person.id)], ["Show in log", () => showLog(`from:"${person.name}"`)]) : {}),
  rooms: (room) => (room ? cardOfRoom(room, ["Go there", () => ext.game.goTo(room.id)], ["Details", () => showRoom(room.id)]) : {}),
};
cards.messages = cards.people;

// The client draws an avatar somewhere in a bigger picture, so it is centred by what is drawn.
const centre = (face) => {
  const bitmap = face.findChildByName("bitmap")?.bitmap;
  if (!bitmap || bitmap === centre[face.name]) return;
  centre[face.name] = bitmap;
  const { x, y, width, height } = bitmap.getColorBoundsRect(0xff000000, 0, false);
  if (width) Object.assign(face, { x: Math.round((FACE[0] - width) / 2) - x, y: Math.round((FACE[1] - height) / 2) - y });
};
const presses = {};
const drawCard = (at, { figure = "", name = "", motto, status, counts, line, first, second }) => {
  const face = find(`${at}_face`);
  face.visible = Boolean(figure);
  if (figure && face.widget && face.widget.figure !== figure) {
    face.widget.figure = figure;
    ext.setTimeout(render, 250);
  }
  centre(face);
  write(`${at}_name`, cut(name, PAGE_W - 220, "bold 16px"));
  write(`${at}_motto`, cut(motto, PAGE_W - 220));
  write(`${at}_status`, status);
  write(`${at}_counts`, cut(counts, PAGE_W - 110));
  write(`${at}_line`, cut(line, PAGE_W - 110));
  for (const [button, pressed] of [["first", first], ["second", second]]) {
    show(`${at}_${button}`, Boolean(pressed));
    if (pressed) write(`${at}_${button}`, pressed[0]);
    presses[`${at}_${button}`] = pressed?.[1];
  }
};
const write = (name, text) => {
  if (find(name) && find(name).caption !== String(text ?? "")) setText(name, text);
};
const refill = (name, text) => valueOf(name) !== text && fill(name, text);

const drawBars = (name, values) => {
  const paper = find(name);
  const bars = (drawBars[name] ??= []);
  const most = Math.max(1, ...values.map(([, value]) => value));
  const step = paper.width / Math.max(1, values.length);
  while (bars.length < values.length) {
    const bar = ext.ui.build(`<layout name="bar" width="4" height="4"><window>${background(0, 0, 4, 4, "ff418db0")}</window></layout>`);
    paper.addChild(bar);
    bars.push(bar);
  }
  bars.forEach((bar, at) => {
    const value = values[at]?.[1] ?? 0;
    bar.visible = value > 0;
    if (!value) return;
    const height = Math.max(2, Math.round((value / most) * BARS));
    const left = Math.round(at * step);
    Object.assign(bar, { x: left, y: BARS - height, width: Math.max(1, Math.round((at + 1) * step) - left - 2), height });
  });
  write(`${name}_text`, values.length ? `${values[0][0]} to ${values.at(-1)[0]}, most ${count(most)}` : "");
};

const HEADS = {
  log: () => ["Activity log", feeds.log.busy && !feeds.log.rows.length ? "Searching" : `${count(feeds.log.rows.length)}${feeds.log.more ? "+" : ""} events`],
  people: () => ["People", many(others().length, "Habbo")],
  rooms: () => ["Rooms", many(seen.rooms.size, "room")],
  messages: () => ["Messages", many(LISTS.messages().length, "Habbo")],
  statistics: () => ["Statistics", many(seen.days.size, "day")],
  options: () => ["Options", me() ? `${me().name}, ${me().server.slice(2)}` : ""],
};
let tables = {};
let menus = {};
let noted = null;
const typesOf = (group) => Object.keys(TYPES).filter((type) => groupOf(type) === group);

const pages = {
  top() {
    const { tab } = state;
    show("tools_log", tab === "log");
    show("tools_find", tab !== "log");
    show("sort", tab === "people");
    for (const name of ["log", "people", "rooms", "messages"]) show(`${name}_well`, name === tab);
    show("chat_well", tab === "messages");
    if (tab === "log") {
      menus.group.show();
      refill("query", state.query);
      tables.log.follow(feeds.log, state.event);
      return drawCard("top", cards.log());
    }
    menus.sort.show();
    const width = PAGE_W - (tab === "people" ? 158 : 0);
    find("find").parent.width = width;
    find("find").width = width - 12;
    refill("find", state.find);
    const rows = LISTS[tab]();
    const id = { people: state.person, rooms: state.room, messages: `user:${state.peer}` }[tab];
    const chosen = rows.find((row) => row.id === id) ?? seen[tab === "rooms" ? "rooms" : "people"].get(id) ?? rows[0];
    tables[tab].show(rows, chosen);
    if (tab === "messages") {
      if (chosen && numberOf(chosen) !== state.peer) state.peer = numberOf(chosen);
      tables.chat.follow(feeds.chat);
    }
    drawCard("top", cards[tab](chosen));
  },
  more() {
    const person = state.more === "person" && seen.people.get(state.person);
    const room = state.more === "room" && seen.rooms.get(state.room);
    write("more_where", TABS.find(([id]) => id === state.tab)[1]);
    const looks = looksOf(person);
    if (person) drawCard("more", { ...cardOfPerson(person, ["Show in log", () => showLog(`from:"${person.name}"`)], alerting(person)), figure: person.kind === "pet" ? "" : looks[state.look % Math.max(1, looks.length)] });
    else if (room) drawCard("more", cardOfRoom(room, ["Go there", () => ext.game.goTo(room.id)], ["Show in log", () => showLog(`room:${room.id}`)]));
    tables.facts.show((person ? personFacts(person) : room ? roomFacts(room) : []).filter(([, value]) => value).map((row, at) => [...row, at]));
    find("note").parent.visible = Boolean(person);
    show("look", looks.length > 1);
    write("look", `Look ${(state.look % Math.max(1, looks.length)) + 1} of ${looks.length}`);
    if (noted !== state.person) fill("note", person?.note ?? "");
    noted = state.person;
  },
  statistics() {
    const days = daysShown();
    const { chat = 0, shout = 0, whisper = 0, traded = 0 } = totalsOf("types");
    write("totals", cut(`${many(sum(days.flatMap(({ hours }) => hours)), "event")}, ${lasted(sum(days.map(({ online }) => online ?? 0)))} online, ${many(chat + shout + whisper, "line")} of chat, ${many(traded, "trade")}`, PAGE_W - 170));
    drawBars("hours", days.length ? Array.from({ length: 24 }, (_, hour) => [`${hour}:00`, sum(days.map(({ hours }) => hours[hour]))]) : []);
    drawBars("days", days.slice(-60).map(({ id, hours }) => [id.slice(5), sum(hours)]));
    menus.span.show();
    menus.ranking.show();
    tables.ranked.show(RANKINGS[state.ranking][1]());
  },
  options() {
    const { state: options } = record;
    for (const name of ["account", "format", "kind"]) menus[name].show();
    check("record", options.on);
    const types = typesOf(state.kind);
    for (let at = 0; at < BOXES; at++) {
      show(`box${at}_row`, at < types.length);
      if (at >= types.length) continue;
      write(`box${at}_text`, labelOf(types[at]));
      check(`box${at}`, !options.off.includes(types[at]));
    }
    tables.alerts.show(options.alerts, options.alerts.find(({ kind, text }) => `${kind}:${text}` === state.alert));
  },
};

let waiting = 0;
const render = () => {
  if (!win?.isOpen) return;
  waiting ||= requestAnimationFrame(() => {
    waiting = 0;
    if (win.isOpen) ext.guard(draw, "drawing the log")();
  });
};
function draw() {
  const shown = state.more ? "more" : state.tab in LISTS || state.tab === "log" ? "top" : state.tab;
  for (const name of Object.keys(pages)) show(`page_${name}`, name === shown);
  for (const [id] of TABS) {
    show(`nav_${id}_on`, id === state.tab);
    tint(`nav_${id}_title`, id === state.tab ? "ffffff" : "666666");
  }
  const [title, text] = HEADS[state.tab]();
  write("head_title", title);
  write("head_text", text);
  write("me_name", cut(me()?.name, 126, "bold 12px"));
  write("me_text", record.state.on ? "Recording" : "Not recording");
  pages[shown]();
}

function setUp() {
  const icon = (name, file) => ext.ui.bitmap(ext.images[file]).then((bitmap) => (find(name).bitmap = bitmap.clone())).catch(() => {});
  icon("head_icon", "icon.png");
  for (const [id] of TABS) {
    icon(`nav_${id}_icon`, `nav/${id}.png`);
    onClick(`nav_${id}`, () => go(id));
  }
  const byId = ({ id }) => id;
  tables = {
    log: new Table("log", [["Time", ({ at }) => whenOf(at), 0.17], ["What", ({ type }) => labelOf(type), 0.17], ["Who", whoOf, 0.18], ["Details", textOf, 0.32], ["Room", ({ room }) => roomOf(room), 0.16]], keyOf, (event) => (state.event = event)),
    people: new Table("people", [["Name", named, 0.24], ["Motto", ({ note, motto }) => note || motto, 0.34], ["Seen", ({ visits }) => count(visits), 0.1], ["Lines", ({ chats }) => count(chats), 0.12], ["Last seen", agoOf, 0.2]], byId, ({ id }) => (state.person = id)),
    rooms: new Table("rooms", [["Room", ({ id }) => roomOf(id), 0.34], ["Owner", ({ owner }) => owner, 0.2], ["Visits", ({ visits }) => count(visits), 0.1], ["Time", ({ time }) => lasted(time ?? 0), 0.18], ["Last visit", agoOf, 0.18]], byId, ({ id }) => (state.room = id)),
    messages: new Table("messages", [["Name", named, 0.72], ["", ({ messages }) => count(messages), 0.28]], byId, (person) => (state.peer = numberOf(person))),
    chat: new Table("chat", [["Time", ({ at }) => whenOf(at), 0.26], ["Who", ({ own, name }) => (own ? "You" : name), 0.2], ["Message", ({ text }) => text, 0.54]], keyOf),
    facts: new Table("facts", [["About", ([name]) => name, 0.2], ["", ([, value]) => value, 0.8]], ([, , at]) => at),
    ranked: new Table("ranked", [["Name", ([name]) => name, 0.7], ["Total", ([, total]) => total, 0.3]], ([name]) => name, ([, , open]) => open?.()),
    alerts: new Table("alerts", [["Word or name", ({ text }) => text, 0.7], ["When", ({ kind }) => (kind === "person" ? "They show up" : "It is said"), 0.3]], ({ kind, text }) => `${kind}:${text}`, ({ kind, text }) => (state.alert = `${kind}:${text}`)),
  };
  const entries = (object, text = ([value, name]) => [value, name]) => Object.entries(object).map(text);
  const bound = (name, key, choices, target = state) => new Menu(name, choices, () => target[key], (value) => (target[key] = value));
  menus = {
    group: bound("group", "group", () => [["", "Everything"], ...entries(GROUPS)]),
    sort: bound("sort", "sort", () => entries(SORTS, ([value, [text]]) => [value, text])),
    span: bound("span", "span", () => SPANS),
    ranking: bound("ranking", "ranking", () => entries(RANKINGS, ([value, [text]]) => [value, text])),
    kind: bound("kind", "kind", () => entries(GROUPS)),
    format: bound("format", "format", () => Object.keys(EXPORTS).map((name) => [name, name]), saved),
    account: new Menu("account", () => accounts.map(({ id, name, server }) => [id, `${name} (${server.slice(2)})`]), looksAt, (id) => {
      Object.assign(state, { account: id === store.account?.id ? "" : id, person: "", room: 0, peer: 0, event: null });
      look();
    }),
  };
  const typed = (name, run) =>
    onChange(name, () => {
      show(`${name}_hint`, !valueOf(name));
      run?.(valueOf(name));
    });
  typed("query", (text) => (state.query = text));
  typed("find", (text) => (state.find = text));
  typed("word");
  typed("note", (note) => {
    const person = seen.people.get(state.person);
    if (person && isLive() && noted === state.person && (person.note ?? "") !== note) store.touch("people", state.person, {}).note = note;
  });
  for (const name of ["top_first", "top_second", "more_first", "more_second"]) onClick(name, () => presses[name]?.());
  onClick("copy", doing(copy));
  onClick("save", doing(save));
  onClick("back", () => (state.more = ""));
  onClick("look", () => state.look++);
  onClick("copy_name", () => navigator.clipboard.writeText(state.more === "room" ? roomOf(state.room) : (seen.people.get(state.person)?.name ?? "")));
  const { state: options } = record;
  const { WINDOW_EVENT_SELECTED: on, WINDOW_EVENT_UNSELECTED: off } = oc.class("WindowEvent");
  const box = (name, get, set) => {
    find(name).addEventListener(on, ext.guard(() => get() || set(true), name));
    find(name).addEventListener(off, ext.guard(() => get() && set(false), name));
    onClick(`${name}_label`, () => set(!get()));
  };
  box("record", () => options.on, (value) => (options.on = value));
  for (let at = 0; at < BOXES; at++) {
    const type = () => typesOf(state.kind)[at];
    box(`box${at}`, () => !options.off.includes(type()), (value) => type() && (options.off = value ? options.off.filter((each) => each !== type()) : [...options.off, type()]));
  }
  const add = (kind) => () => {
    if (valueOf("word").trim()) setAlert(kind, valueOf("word").trim(), true);
    fill("word", "");
  };
  onClick("add_word", add("word"));
  onClick("add_person", add("person"));
  onClick("remove", () => {
    const [kind, ...text] = state.alert.split(":");
    if (kind) setAlert(kind, text.join(":"), false);
    state.alert = "";
  });
  onClick("erase", () => erase().catch((error) => ext.fail(error, "erasing the log")));
}

function open() {
  win ??= ext.ui.layout(layout());
  const fresh = !win.element;
  win.open();
  if (!win.element) return;
  if (fresh) {
    const [x, y] = ext.storage.get("place", [90, 30]);
    Object.assign(win.element, { x: Math.max(0, Math.min(x, innerWidth - 80)), y: Math.max(0, Math.min(y, innerHeight - 60)) });
    setUp();
  }
  look();
  again();
}
const toggle = () => (win?.isOpen ? win.close() : open());
record.state.watch(render);
saved.watch(render);
ext.setInterval(() => {
  if (!win?.isOpen) return;
  render();
  const place = [win.element.x, win.element.y];
  if (String(ext.storage.get("place", "")) !== String(place)) ext.storage.set("place", place);
}, 1000);
ext.ui.command([":log", ":activity"], toggle);
ext.ui.menu("Activity log", open);
