const ext = oc.extension();
const { xml, INK, View, recorded, current, readRoom, forget, built, kindOf, apply, roomName, replay, speed, start, play, pause, seek, stop, shownHistory } = ext.parts;
const { node, background, container, action, menu, table, about, CARD } = xml;

const ROWS = 200;
const BAR = CARD + 40;
const SPEEDS = [1, 2, 5, 10, 25, 50, 100];

const state = ext.state({ source: "recorded" });
const changes = () => current()?.history.events.length ?? 0;
const source = () => (changes() ? state.source : "now");
const plural = (number, word) => `${number.toLocaleString("en")} ${word}${number === 1 ? "" : "s"}`;
const clock = (time) => (time ? new Date(time).toLocaleTimeString("en-GB") : "");
const since = (time) => new Date(time).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const titleOf = (type, wall) => {
  const data = ext.game.engine?.sessionDataManager;
  const found = wall ? data?.getWallItemData(type) : data?.getFloorItemData(type);
  return found?.localizedName || (wall ? "Wall item" : "Furni");
};

// Every step of a history as a row. Worked out again only when the history has grown.
let listed = { history: null, count: -1, rows: [] };
function rowsOf(history) {
  if (!history) return [];
  const { events } = history;
  if (listed.history === history && listed.count === events.length && listed.last === events.at(-1)) return listed.rows;
  const items = { ...history.base };
  const rows = events.map(([time, key, item], at) => {
    const row = { at: at + 1, time, what: kindOf(items[key], item), name: titleOf((item ?? items[key])?.[0], key < 0) };
    apply(items, key, item);
    return row;
  });
  listed = { history, count: events.length, last: events.at(-1), rows };
  return rows;
}

function begin(at = 0) {
  const items = source() === "now" ? readRoom() : null;
  const history = items ? built(items) : source() === "recorded" ? structuredClone(current().history) : null;
  if (!history) return ext.ui.toast("The room is not read yet.");
  start(history, at);
}
const toggle = () => {
  if (!replay.on) begin();
  if (replay.playing) pause();
  else play();
};
async function clear() {
  const room = current();
  if (!(await ext.ui.confirm(`Forget ${plural(changes(), "change")} recorded in ${roomName()}?`, { yes: "Forget" }))) return;
  if (current() !== room) return;
  stop();
  forget();
}

const status = () => {
  if (replay.on) return [`${replay.playing ? "Playing" : replay.at === replay.total ? "At the end" : "Paused"}, only on your screen`, INK.green];
  return recorded.ready ? ["Recording", INK.green] : [ext.game.room ? "Reading the room" : "Not in a room", INK.grey];
};
function card(view) {
  const room = current();
  const [words, tone] = status();
  const step = replay.on && `Step ${replay.at} of ${replay.total}`;
  const can = recorded.ready && (changes() || Object.keys(room.items).length);
  view.card("room", {
    title: recorded.ready || ext.game.room ? roomName() : "No room",
    from: changes() ? `Recorded since ${since(room.history.from)}` : "",
    status: words,
    tone,
    counts: recorded.ready ? (changes() ? plural(changes(), "change") : "No changes yet") : "",
    line: step ? [step, clock(rowsOf(shownHistory())[replay.at - 1]?.time)].filter(Boolean).join(", ") : recorded.ready ? `${Object.keys(room.items).length.toLocaleString("en")} furni now` : "",
    buttons: [
      can ? [replay.playing ? "Pause" : "Play", toggle] : null,
      replay.on ? ["Stop", stop] : null,
      changes() ? ["Forget", clear] : null,
    ],
  });
}

const page = {
  xml: (w, h) =>
    about(0, 0, w, "room", "none") +
    menu(0, CARD + 8, 190, "source") + menu(198, CARD + 8, 150, "speed") + action(w - 162, CARD + 7, 78, "back", "Back", "", 26) + action(w - 78, CARD + 7, 78, "forward", "Forward", "", 26) +
    background(0, BAR + 3, w, 8, "ffb4b4ae", "track") + background(0, BAR + 3, 1, 8, "ff3f9b4c", "done") +
    container(0, BAR, w, 14, "bar_box", node("region", { x: 0, y: 0, width: w, height: 14, params: 17, style: 0, name: "bar", treshold: 0 })) +
    table(0, BAR + 22, w, h - BAR - 22, "steps"),
  setUp(view) {
    view.menu("source", () => (changes() ? [["recorded", "As recorded"], ["now", "As it stands now"]] : [["now", "As it stands now"]]), {
      get: source,
      set: (value) => {
        stop();
        state.source = value;
      },
    });
    view.menu("speed", SPEEDS.map((steps) => [steps, `${steps} a second`]), { get: () => speed.steps, set: (steps) => (speed.steps = steps) });
    view.table("steps", [["Time", ({ time }) => clock(time), 0.18], ["Change", ({ what }) => what, 0.18], ["Furni", ({ name }) => name, 0.64]], ({ at }) => at, ({ at }) => {
      if (!replay.on) return begin(at);
      pause();
      seek(at);
    });
    for (const [name, by] of [["back", -1], ["forward", 1]])
      view.onClick(name, () => {
        pause();
        seek(replay.at + by);
      });
    view.onClick("bar", (event) => {
      if (!replay.on) begin();
      seek((event.localX / view.find("bar").width) * replay.total);
    });
  },
  draw(view) {
    card(view);
    const history = replay.on ? shownHistory() : source() === "recorded" ? current()?.history : null;
    const all = rowsOf(history);
    const at = replay.on ? replay.at : all.length;
    const rows = all.slice(Math.max(0, at - ROWS), at).reverse();
    view.tables.steps.show(rows, replay.on ? rows[0] : null);
    view.show("back", replay.on && replay.at > 0);
    view.show("forward", replay.on && replay.at < replay.total);
    const share = replay.on && replay.total ? replay.at / replay.total : 0;
    view.show("done", share > 0);
    view.find("done").width = Math.max(1, Math.round(view.w * share));
  },
};

const view = new View({
  id: "timelapse", title: "Timelapse", command: ":timelapse",
  pages: { room: page },
  head: () => ["Timelapse", replay.on ? "Replaying" : changes() ? plural(changes(), "change") : "No changes yet"],
  watch: [state, recorded, replay, speed],
});
// Closing the window ends the replay, as its buttons go with it.
ext.setInterval(() => replay.on && !view.isOpen && stop(), 200);
ext.parts = { ...ext.parts, view };
