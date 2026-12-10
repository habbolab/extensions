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
  return room ? { room: room.id, furni: room.furni, wallItems: room.wallItems, users: room.users } : null;
};

const view = ext.ui.window({ title: "Room export", width: 460, watch: state, refresh: 2000 }, (ui) => [
  ui.text(summary),
  ui.select("Show", state.ref("show"), [["furni", "Furni"], ["users", "Users, pets and bots"]]),
  ui.table({
    height: 240,
    columns: [["name", "Name", 0.62], ["where", "Where", 0.2], ["id", "Id", 0.18]],
    rows,
    key: (item) => `${item.index ?? item.id}:${item.x}:${item.y}`,
    format: (item, column) => (column === "where" ? (item.wall ? "wall" : `${item.x}, ${item.y}`) : column === "name" ? item.name || item.className : item[column]),
  }),
  ui.button("Copy as JSON", () => navigator.clipboard?.writeText(JSON.stringify(exported(), null, 1)), { disabled: () => !ext.game.room }),
]);

ext.ui.command(":export", () => view.open());
ext.ui.menu("Room export", () => view.open());
