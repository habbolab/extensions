const ext = oc.extension();
const { View, xml, INK, talks, templates, mail, complete, connect, friends, friendOf, readAll, readOne, stop, search, fill, addTemplate, send } = ext.parts;
const { about, field, menu, table, action, CARD } = xml;

const BUTTON = CARD + 8;
const LIST = CARD + 44;
const state = ext.state({ find: "", friend: 0, picked: "", template: "" });
const two = (number) => String(number).padStart(2, "0");
const when = (time) => {
  const date = new Date(time);
  const clock = `${two(date.getHours())}:${two(date.getMinutes())}`;
  return date.toDateString() === new Date().toDateString() ? clock : `${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()} ${clock}`;
};
const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    ext.ui.toast(error.message);
  }
}, "a button");
const chat = (id) => ext.ui.windowManager.context.createLinkEvent(`messenger/${id}`);
const choices = (everybody) => () => [[0, everybody], ...friends().map(({ id, name }) => [id, name])];

// A long message goes over two lines of the card.
function halves(text, size = 70) {
  if (text.length <= size) return [text, ""];
  const at = text.lastIndexOf(" ", size);
  return [text.slice(0, at > size / 2 ? at : size), text.slice(at > size / 2 ? at + 1 : size)];
}

const pages = {};
pages.messages = {
  xml: (w, h) =>
    about(0, 0, w, "message", "avatar") +
    field(0, BUTTON, w - 316, "find", "Search") + menu(w - 308, BUTTON + 2, 180, "who") + action(w - 120, BUTTON, 120, "read", "Read all", "green", 28) +
    table(0, LIST, w, h - LIST, "found"),
  setUp(view) {
    view.table("found", [["When", (row) => when(row.time), 0.2], ["Friend", (row) => row.with, 0.18], ["From", (row) => (row.mine ? "You" : "Them"), 0.1], ["Message", (row) => row.text, 0.52]], (row) => row.key, (row) => (state.picked = row.key));
    view.menu("who", choices("All friends"), state.ref("friend"));
    view.typed("find", (words) => (state.find = words));
    view.onClick("read", act(async () => {
      if (mail.work) return stop();
      if (state.friend) return readOne(state.friend);
      const count = friends().length;
      if (count && (await ext.ui.confirm(`Ask the hotel for the last messages with ${count} ${count === 1 ? "friend" : "friends"}, one at a time?`, { yes: "Read" }))) await readAll();
    }));
  },
  draw(view) {
    const rows = search(state.find, state.friend);
    const row = rows.find(({ key }) => key === state.picked) ?? rows[0];
    view.tables.found.show(rows.slice(0, 500), row);
    view.write("read", mail.work ? "Stop" : !state.friend ? "Read all" : talks.has(state.friend) ? "Read older" : "Read");
    view.show("read", Boolean(mail.work) || (state.friend ? !complete.has(state.friend) : friends().length > 0));
    const friend = row && friendOf(row.friend);
    const [first, second] = halves(row?.text ?? "");
    const progress = mail.work === "all" ? `Reading ${Math.min(mail.done + 1, mail.total)} of ${mail.total}` : mail.work ? "Reading" : "";
    view.card("message", row ? {
      figure: friend?.figure,
      title: row.with,
      from: progress || `${row.mine ? "You" : "Them"}, ${when(row.time)}`,
      counts: first,
      line: second,
      buttons: [["Open chat", () => chat(row.friend)], state.friend !== row.friend && ["Only them", () => (state.friend = row.friend)]].filter(Boolean),
    } : { title: progress || (talks.size || state.find ? "Nothing found" : "Nothing read yet") });
  },
};

pages.templates = {
  xml: (w, h) =>
    about(0, 0, w, "template", "avatar") +
    menu(0, BUTTON + 2, 180, "to") + field(188, BUTTON, w - 424, "new", "New message") +
    action(w - 228, BUTTON, 110, "add", "Add", "", 28) + action(w - 110, BUTTON, 110, "drop", "Remove", "red", 28) +
    table(0, LIST, w, h - LIST, "texts"),
  setUp(view) {
    view.table("texts", [["Message", (row) => row.text, 1]], (row) => row.text, (row) => (state.template = row.text));
    view.menu("to", choices("Pick a friend"), state.ref("friend"));
    view.typed("new");
    view.onClick("add", act(() => {
      const text = view.valueOf("new");
      if (!addTemplate(text)) return;
      state.template = text.replace(/\s+/g, " ").trim();
      view.fill("new", "");
      view.show("new_hint", true);
    }));
    view.onClick("drop", act(() => templates.remove((each) => each.text === state.template)));
  },
  draw(view) {
    const rows = [...templates];
    const row = rows.find(({ text }) => text === state.template);
    const friend = friendOf(state.friend);
    view.tables.texts.show(rows, row);
    view.show("drop", Boolean(row));
    const [first, second] = halves(row ? fill(row.text, friend?.name ?? "{name}") : "");
    view.card("template", {
      figure: friend?.figure,
      title: friend ? `To ${friend.name}` : "No friend picked",
      from: friend ? (friend.online ? "Online" : "Offline") : "",
      counts: row ? first : rows.length ? "No message picked" : "No messages yet",
      line: second,
      buttons: friend && row ? [["Send", act(() => send(friend.id, row.text) && ext.ui.toast(`Sent to ${friend.name}`))], ["Open chat", () => chat(friend.id)]] : [],
    });
  },
};

const view = new View({
  id: "mail-desk",
  title: "Mail desk",
  sections: [["messages", "Messages"], ["templates", "Templates"]],
  pages,
  head: () => ["Mail desk", `${search("").length.toLocaleString("en")} messages read`],
  watch: [mail, state, templates],
  command: ":mail",
  onOpen: () => {
    connect();
    // The list and the messenger answer a moment later.
    ext.setTimeout(() => view.render(), 100);
  },
});
connect();
ext.parts.view = view;
