const ext = oc.extension();
const state = ext.state({ search: "", picked: null, grouped: false });

const nameOf = (item) => item.name || item.className;
const keyOf = (item) => (state.grouped ? item.name : `${item.wall ? "wall" : "floor"}:${item.id}`);
const found = () => {
  const room = ext.game.room;
  if (!room) return [];
  const search = state.search.trim().toLowerCase();
  const all = [...room.furni, ...room.wallItems];
  return search ? all.filter((item) => `${item.name} ${item.className}`.toLowerCase().includes(search)) : all;
};
const counted = () => {
  const groups = new Map();
  for (const item of found()) groups.set(nameOf(item), (groups.get(nameOf(item)) ?? 0) + 1);
  return [...groups].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
};
const picked = () => (state.grouped || !state.picked ? null : found().find((item) => !item.wall && keyOf(item) === keyOf(state.picked)) ?? null);

ext.ui.window({ title: "Furni finder", width: 440, watch: [state, ext.game], command: ":find", menu: true }, (ui) => [
  ui.row(ui.input("Search", state.ref("search")), ui.toggle("Group by name", state.ref("grouped"), { width: 140 })),
  ui.table({
    height: 240,
    columns: [
      { label: "Name", value: nameOf, width: 0.62 },
      { label: "Where", value: (item) => (state.grouped ? `${item.count} in the room` : item.wall ? "wall" : `${item.x}, ${item.y}`), width: 0.2 },
      { label: "Id", value: "id", width: 0.18 },
    ],
    rows: () => (state.grouped ? counted() : found()),
    key: keyOf,
    selected: state.ref("picked"),
  }),
  ui.row(
    ui.text(() => `${found().length} found`),
    ui.button("Walk there", () => {
      const item = picked();
      if (item) ext.game.walk(item.x, item.y);
    }, { width: 120, disabled: () => !picked() }),
  ),
]);
