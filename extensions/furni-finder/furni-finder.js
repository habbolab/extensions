const ext = oc.extension();
const state = ext.state({ search: "", picked: null, grouped: false });

const found = () => {
  const room = ext.game.room;
  if (!room) return [];
  const search = state.search.trim().toLowerCase();
  const all = [...room.furni, ...room.wallItems];
  return search ? all.filter((item) => `${item.name} ${item.className}`.toLowerCase().includes(search)) : all;
};
const counted = () => {
  const groups = new Map();
  for (const item of found()) groups.set(item.name || item.className, (groups.get(item.name || item.className) ?? 0) + 1);
  return [...groups].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
};

const rows = () => (state.grouped ? counted() : found());

const view = ext.ui.window({ title: "Furni finder", width: 440, watch: state, refresh: 2000 }, (ui) => [
  ui.row(ui.input(null, state.ref("search")), ui.toggle("Group by name", state.ref("grouped"), { width: 140 })),
  ui.table({
    height: 240,
    columns: [["name", "Name", 0.52], ["where", "Where", 0.26], ["id", "Id", 0.22]],
    rows,
    key: (item) => (state.grouped ? `${item.name}:${item.count}` : `${item.id}:${item.x}:${item.y}`),
    format: (item, column) => {
      if (state.grouped) return column === "name" ? item.name : column === "where" ? `${item.count} in the room` : "";
      if (column === "where") return item.wall ? "wall" : `${item.x}, ${item.y}`;
      return column === "name" ? item.name || item.className : item[column];
    },
    onSelect: (item) => (state.picked = state.grouped ? null : item.id),
  }),
  ui.row(
    ui.text(() => `${found().length} found`),
    ui.button("Walk there", () => {
      const item = found().find((entry) => entry.id === state.picked);
      if (item && !item.wall) ext.game.walk(item.x, item.y);
    }, { width: 120 }),
  ),
]);

ext.ui.command(":find", () => view.open());
ext.ui.menu("Furni finder", () => view.open());
