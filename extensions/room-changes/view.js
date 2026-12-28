const ext = oc.extension();
const { View, xml, INK, paint, options, visit, chosen, showMarks, dataOf, summaryOf, forgetRoom, forgetAll, keptRooms, roomName, ROW } = ext.parts;
const { about, menu, checkbox, table, CARD } = xml;

const ROWS = CARD + 8;
const LIST = CARD + 40;
const KINDS = [["all", "All changes"], ["added", "Added"], ["removed", "Removed"], ["moved", "Moved"], ["state", "Switched"]];
const CAPTION = { added: "Added", removed: "Removed", moved: "Moved", state: "Switched" };
const TONE = { added: INK.green, removed: INK.red, moved: "2f6fc0", state: INK.amber };

const state = ext.state({ kind: "all" });

const ago = (time, now = Date.now()) => {
  const minutes = Math.round((now - time) / 60_000);
  const say = (count, word) => `${count} ${word}${count === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "a moment ago";
  if (minutes < 60) return say(minutes, "minute");
  if (minutes < 60 * 48) return say(Math.round(minutes / 60), "hour");
  return say(Math.round(minutes / 1440), "day");
};
const itemOf = (row) => {
  const data = dataOf(row);
  return data ? { key: `${row[ROW.WALL] ? "w" : "f"} ${row[ROW.TYPE]}`, typeId: row[ROW.TYPE], wall: Boolean(row[ROW.WALL]), title: data.localizedName || data.className } : null;
};
const spot = (row) => (row[ROW.WALL] ? "the wall" : `${row[ROW.X]}, ${row[ROW.Y]}, height ${row[ROW.Z]}`);
const detail = ({ kind, now, was }) => {
  if (kind === "added") return `${now[ROW.WALL] ? "On" : "At"} ${spot(now)}`;
  if (kind === "removed") return `Was ${was[ROW.WALL] ? "on" : "at"} ${spot(was)}`;
  if (kind === "state") return `State ${was[ROW.STATE] || "0"} to ${now[ROW.STATE] || "0"}`;
  if (spot(now) !== spot(was)) return `From ${spot(was)}`;
  return now[ROW.DIR] === was[ROW.DIR] ? "Moved on the wall" : "Turned";
};

const rows = () => visit.changes.map((change, at) => ({ ...change, at, item: itemOf(change.now ?? change.was) })).filter(({ kind }) => state.kind === "all" || kind === state.kind);
const nothing = () => {
  if (!ext.game.room) return "No room";
  if (visit.status === "first") return "First visit";
  if (visit.status === "failed") return "The room could not be read";
  if (visit.status === "forgotten") return "Forgotten";
  if (visit.status !== "done") return "Reading the room";
  return visit.changes.length ? "Nothing of this kind" : "Nothing changed";
};

const page = {
  xml: (w, h) => about(0, 0, w, "change") + menu(0, ROWS, 180, "kind") + checkbox(196, ROWS + 1, 130, "marks", "Show in room") + checkbox(340, ROWS + 1, 190, "tell", "Tell when entering") + table(0, LIST, w, h - LIST, "changes"),
  setUp(view) {
    view.table("changes", [
      ["Change", (row) => CAPTION[row.kind], 0.14],
      ["Furni", (row) => row.item?.title ?? "Unknown", 0.42],
      ["Details", detail, 0.44],
    ], (row) => row.at, (row) => (chosen.at = row.at));
    view.menu("kind", KINDS, state.ref("kind"));
    view.box("marks", options.ref("marks"));
    view.box("tell", options.ref("tell"));
  },
  draw(view) {
    const shown = rows();
    const row = shown.find(({ at }) => at === chosen.at) ?? null;
    view.tables.changes.show(shown, row);
    const since = visit.status === "done" ? `Last visit ${ago(visit.since)}` : "";
    const rooms = keptRooms();
    // The green button goes through the changes, what throws away stays white.
    const next = shown.length > 0 && ["Next change", () => (chosen.at = shown[(shown.indexOf(row) + 1) % shown.length].at)];
    const buttons = [
      next || null,
      visit.status === "done" && ["Forget room", () => (forgetRoom(visit.id), Object.assign(visit, { status: "forgotten", changes: [], version: visit.version + 1 }))],
      rooms > 0 && ["Forget all", async () => {
        if (await ext.ui.confirm(`Forget how ${rooms} ${rooms === 1 ? "room" : "rooms"} looked?`, { title: "Room changes", yes: "Forget" })) {
          forgetAll();
          Object.assign(visit, { changes: [], status: visit.id ? "forgotten" : "", version: visit.version + 1 });
        }
      }],
    ];
    view.card("change", {
      title: ext.game.room ? roomName() : "No room",
      from: since,
      status: row ? `${CAPTION[row.kind]}: ${row.item?.title ?? "Unknown"}` : visit.changes.length ? summaryOf(visit.changes) : nothing(),
      tone: row ? TONE[row.kind] : visit.changes.length ? INK.green : INK.grey,
      counts: row ? detail(row) : "",
      line: `${rooms} ${rooms === 1 ? "room" : "rooms"} remembered`,
      buttons: [buttons[0], ...buttons.slice(1).filter(Boolean)],
    });
    paint(view, "change_picture", row?.item ?? shown[0]?.item ?? null);
  },
};

const marked = () => showMarks(view.isOpen && options.marks);
const view = new View({
  id: "room_changes",
  title: "Room changes",
  command: ":changes",
  pages: { main: page },
  head: () => ["Room changes", ext.game.room ? roomName() : ""],
  watch: [state, options, visit, chosen, ext.game],
  onOpen: () => marked(),
});
view.redraw = () => view.render();
options.watch(marked);
visit.watch(() => (chosen.at = -1));
// Closed, the room is as it was.
let open = false;
ext.setInterval(() => {
  if (open === view.isOpen) return;
  open = view.isOpen;
  marked();
}, 250);
