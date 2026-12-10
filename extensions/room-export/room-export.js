const ext = oc.extension();
const state = ext.state({ show: "furni" });

const rows = () => {
  const room = ext.game.room;
  if (!room) return [];
  return state.show === "users" ? room.users : [...room.furni, ...room.wallItems];
};

const view = ext.ui.window({ title: "Room export", width: 460, watch: state, refresh: 2000 }, (ui) => [
  ui.text(() => (ext.game.room ? `Room ${ext.game.room.id}: ${ext.game.room.furni.length} furni, ${ext.game.room.wallItems.length} on the walls, ${ext.game.room.users.length} users, pets and bots` : "Go into a room first.")),
  ui.select("Show", state.ref("show"), [["furni", "Furni"], ["users", "Users, pets and bots"]]),
  ui.table({
    height: 240,
    columns: [["name", "Name", 0.62], ["where", "Where", 0.2], ["id", "Id", 0.18]],
    rows,
    key: (item) => `${item.id}:${item.x}:${item.y}`,
    format: (item, column) => (column === "where" ? (item.wall ? "wall" : `${item.x}, ${item.y}`) : column === "name" ? item.name || item.className : item[column]),
  }),
  ui.button("Copy as JSON", () => navigator.clipboard?.writeText(JSON.stringify({ room: ext.game.room?.id, furni: ext.game.room?.furni, wallItems: ext.game.room?.wallItems, users: ext.game.room?.users }, null, 1))),
]);

ext.ui.command(":export", () => view.open());
ext.ui.menu("Room export", () => view.open());
