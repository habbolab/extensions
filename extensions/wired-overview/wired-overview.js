const ext = oc.extension();
const KINDS = [
  ["trg", "Trigger", "triggers"],
  ["cnd", "Condition", "conditions"],
  ["act", "Effect", "effects"],
  ["slc", "Selector", "selectors"],
  ["xtra", "Add-on", "add-ons"],
  ["var", "Variable", "variables"],
];
const BOX = /^(?:wf_|test_)(?:proto_|ltdproto_|test_)?(trg|cnd|act|slc|xtra|var)(?:_|$)/;
const state = ext.state({ picked: null });

const kindOf = (item) => {
  const code = BOX.exec(item.className ?? "")?.[1];
  return KINDS.find(([part]) => part === code)?.[1] ?? null;
};
const stacks = () => {
  const found = new Map();
  for (const item of ext.game.room?.furni ?? []) {
    const kind = kindOf(item);
    if (!kind) continue;
    const key = `${item.x},${item.y}`;
    if (!found.has(key)) found.set(key, { key, x: item.x, y: item.y, items: [] });
    found.get(key).items.push({ ...item, kind });
  }
  for (const stack of found.values()) stack.items.sort((a, b) => a.z - b.z);
  return [...found.values()].sort((a, b) => a.y - b.y || a.x - b.x);
};
const summary = (stack) =>
  KINDS.map(([, kind, many]) => [stack.items.filter((item) => item.kind === kind).length, kind.toLowerCase(), many])
    .filter(([amount]) => amount)
    .map(([amount, one, many]) => `${amount} ${amount === 1 ? one : many}`)
    .join(", ");
const picked = () => {
  const all = stacks();
  return all.find((stack) => stack.key === state.picked?.key) ?? all[0] ?? null;
};

ext.ui.window({ title: "Wired overview", width: 520, watch: [state, ext.game], command: ":wired", menu: true }, (ui) => [
  ui.text(() => {
    const all = stacks();
    return all.length ? `${all.length} wired stack${all.length === 1 ? "" : "s"}, ${all.reduce((sum, stack) => sum + stack.items.length, 0)} boxes` : "No wired in this room.";
  }),
  ui.table({
    height: 180,
    columns: [
      { label: "Tile", value: (stack) => `${stack.x}, ${stack.y}`, width: 0.16 },
      { label: "In the stack", value: summary, width: 0.84 },
    ],
    rows: stacks,
    key: (stack) => stack.key,
    selected: state.ref("picked"),
  }),
  ui.table({
    height: 160,
    columns: [
      { label: "Kind", value: "kind", width: 0.2 },
      { label: "Box", value: (item) => item.name || item.className, width: 0.62 },
      { label: "Height", value: (item) => Number(item.z).toFixed(2), width: 0.18 },
    ],
    rows: () => picked()?.items ?? [],
  }),
  ui.row(
    ui.text(() => {
      const stack = picked();
      return stack ? `Tile ${stack.x}, ${stack.y}` : "Pick a stack";
    }),
    ui.button("Walk there", () => {
      const stack = picked();
      if (stack) ext.game.walk(stack.x, stack.y);
    }, { width: 120, disabled: () => !picked() }),
  ),
]);
