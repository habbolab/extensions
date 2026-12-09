const ext = oc.extension();
const state = ext.state({ picked: null, message: "" });

const users = () => (ext.game.room?.users ?? []).filter((user) => user.kind === "user");
const picked = () => users().find((user) => user.index === state.picked) ?? null;

const view = ext.ui.window({ title: "Room info", width: 420, watch: state, refresh: 1000 }, (ui) => [
  ui.text(() => {
    const room = ext.game.room;
    return room ? `Room ${room.id}: ${users().length} users, ${room.furni.length} furni, ${room.wallItems.length} on the walls` : "Go into a room first.";
  }),
  ui.row(
    ui.table({
      height: 200,
      columns: [["name", "Name", 0.6], ["where", "Where", 0.4]],
      rows: users,
      key: (user) => `${user.index}:${user.x}:${user.y}`,
      format: (user, column) => (column === "where" ? `${user.x}, ${user.y}` : user.name),
      onSelect: (user) => (state.picked = user.index),
    }),
    ui.column(
      ui.avatar(() => picked()?.figure ?? "", { width: 64, height: 110 }),
      ui.text(() => picked()?.name ?? "Pick someone", { bold: true, width: 100 }),
      ui.text(() => picked()?.motto ?? "", { lines: 2, width: 100 }),
    ),
  ),
  ui.section(
    "Whisper",
    ui.row(
      ui.input(null, state.ref("message")),
      ui.button("Send", () => {
        const user = picked();
        if (!user || !state.message.trim()) return;
        ext.game.whisper(user.name, state.message.trim());
        state.message = "";
      }, { width: 80 }),
    ),
  ),
  ui.row(
    ui.button("Walk there", () => {
      const user = picked();
      if (user) ext.game.walk(user.x, user.y);
    }),
    ui.button("Copy names", () => navigator.clipboard?.writeText(users().map((user) => user.name).join("\n"))),
  ),
]);

ext.ui.command(":roominfo", () => view.open());
ext.ui.menu("Room info", () => view.open());
