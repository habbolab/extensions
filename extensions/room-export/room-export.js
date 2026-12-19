const ext = oc.extension();
const state = ext.state({ show: "furni" });

const rows = () => {
  const room = ext.game.room;
  if (!room) return [];
  return state.show === "users" ? room.users : [...room.furni, ...room.wallItems];
};
const summary = () => {
  const room = ext.game.room;
  if (!room) return "Go into a room first.";
  return `Room ${room.id}: ${room.furni.length} furni, ${room.wallItems.length} on the walls, ${room.users.length} users, pets and bots`;
};
const exported = () => {
  const room = ext.game.room;
  return JSON.stringify(room ? { room: room.id, furni: room.furni, wallItems: room.wallItems, users: room.users } : null, null, 1);
};

ext.ui.window({ title: "Room export", width: 460, watch: [state, ext.game], command: ":export", menu: true }, (ui) => [
  ui.text(summary),
  ui.select("Show", state.ref("show"), [["furni", "Furni"], ["users", "Users, pets and bots"]]),
  ui.table({
    height: 240,
    columns: [
      { label: "Name", value: (item) => item.name || item.className, width: 0.62 },
      { label: "Where", value: (item) => (item.wall ? "wall" : `${item.x}, ${item.y}`), width: 0.2 },
      { label: "Id", value: "id", width: 0.18 },
    ],
    rows,
  }),
  ui.copy("Copy as JSON", exported, { disabled: () => !ext.game.room }),
]);
