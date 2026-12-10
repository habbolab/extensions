const ext = oc.extension();
const KINDS = [
  ["trg", "trigger", "Triggers"],
  ["cnd", "condition", "Conditions"],
  ["act", "effect", "Effects"],
  ["slc", "selector", "Selectors"],
  ["xtra", "add-on", "Add-ons"],
  ["var", "variable", "Variables"],
];
const BOX = /^(?:wf_|test_)(?:proto_|ltdproto_|test_)?(trg|cnd|act|slc|xtra|var)(?:_|$)/;
const state = ext.state({ picked: null });

const kindOf = (item) => {
  const code = BOX.exec(item.className ?? "")?.[1];
  return KINDS.find(([part]) => part === code)?.[1] ?? null;
};
const stacks = () => {
  const room = ext.game.room;
  if (!room) return [];
  const found = new Map();
  for (const item of room.furni) {
    const kind = kindOf(item);
    if (!kind) continue;
    const key = `${item.x},${item.y}`;
    if (!found.has(key)) found.set(key, { key, x: item.x, y: item.y, items: [] });
    found.get(key).items.push({ ...item, kind });
  }
  for (const stack of found.values()) stack.items.sort((a, b) => a.z - b.z);
  return [...found.values()].sort((a, b) => a.y - b.y || a.x - b.x);
};
const count = (stack, kind) => stack.items.filter((item) => item.kind === kind).length;
const summary = (stack) => KINDS.map(([, kind, title]) => [count(stack, kind), title.toLowerCase()]).filter(([amount]) => amount).map(([amount, title]) => `${amount} ${amount === 1 ? title.replace(/s$/, "") : title}`).join(", ");
const picked = () => stacks().find((stack) => stack.key === state.picked) ?? stacks()[0] ?? null;

const view = ext.ui.window({ title: "Wired overview", width: 520, watch: state, refresh: 2000 }, (ui) => [
  ui.text(() => {
    const all = stacks();
    return all.length ? `${all.length} wired stack${all.length === 1 ? "" : "s"}, ${all.reduce((sum, stack) => sum + stack.items.length, 0)} boxes` : "No wired in this room.";
  }),
  ui.table({
    height: 180,
    columns: [["where", "Tile", 0.16], ["what", "In the stack", 0.84]],
    rows: stacks,
    key: (stack) => `${stack.key}:${stack.items.length}`,
    format: (stack, column) => (column === "where" ? `${stack.x}, ${stack.y}` : summary(stack)),
    onSelect: (stack) => (state.picked = stack?.key ?? null),
  }),
  ui.table({
    height: 160,
    columns: [["kind", "Kind", 0.2], ["name", "Box", 0.62], ["z", "Height", 0.18]],
    rows: () => picked()?.items ?? [],
    key: (item) => `${item.id}:${item.z}`,
    format: (item, column) => (column === "kind" ? item.kind : column === "name" ? item.name || item.className : Number(item.z).toFixed(2)),
  }),
  ui.row(
    ui.text(() => (picked() ? `Tile ${picked().x}, ${picked().y}` : "Pick a stack")),
    ui.button("Walk there", () => {
      const stack = picked();
      if (stack) ext.game.walk(stack.x, stack.y);
    }, { width: 120, disabled: () => !picked() }),
  ),
]);

ext.ui.command(":wired", () => view.open());
ext.ui.menu("Wired overview", () => view.open());
