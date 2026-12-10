const ext = oc.extension();
const MIN_GAP = 250;
const stored = ext.storage.get("rules", []);
const rules = (Array.isArray(stored) ? stored : []).filter((rule) => rule && Number.isFinite(rule.id) && typeof rule.when == "string" && typeof rule.then == "string");
const state = ext.state({ rules, picked: null, when: "in:Chat", contains: "", then: "", delay: 0 });
const last = new Map();
let own = false;

const save = () => ext.storage.set("rules", state.rules);
const parseWhen = (text) => {
  const [side, ...rest] = String(text).trim().split(":");
  const name = rest.join(":").trim();
  return ["in", "out", "key"].includes(side) && name ? { side, name } : null;
};
const keyOf = (event) => {
  if (/^[a-z]$/i.test(event.key)) return event.key.toUpperCase();
  if (/^Digit\d$/.test(event.code)) return event.code.slice(5);
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (event.key === " ") return "Space";
  return event.key.length === 1 ? event.key.toUpperCase() : event.key;
};
const comboOf = (event) => [event.ctrlKey && "Ctrl", event.metaKey && "Meta", event.altKey && "Alt", event.shiftKey && "Shift", keyOf(event)].filter(Boolean).join("+");

const pick = (values, path) => path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), values);
const fillIn = (text, message) => {
  if (!message || !text.includes("$")) return text;
  let values = null;
  return text.replace(/\$(\d+|[A-Za-z_][\w.]*)/g, (whole, key) => {
    if (/^\d+$/.test(key)) return String(message.parts?.[Number(key) - 1]?.[1] ?? whole);
    values ??= ext.packets.plain(message.values) ?? {};
    const found = pick(values, key);
    return found == null || typeof found == "object" ? whole : String(found);
  });
};

const fire = (rule, message = null) => {
  const now = Date.now();
  if (now - (last.get(rule.id) ?? 0) < MIN_GAP) return;
  last.set(rule.id, now);
  const text = fillIn(rule.then, message);
  ext.setTimeout(() => {
    own = true;
    try {
      const done = text.trim().startsWith("{in:") ? ext.packets.inject(text) : ext.packets.send(text);
      rule.count = (rule.count ?? 0) + 1;
      if (!done) rule.failed = (rule.failed ?? 0) + 1;
    } catch (error) {
      rule.failed = (rule.failed ?? 0) + 1;
      ext.fail(error, `the trigger ${rule.when}`);
    } finally {
      own = false;
    }
    state.rules = [...state.rules];
  }, Math.max(0, Number(rule.delay) || 0));
};

const mine = (message) => message.direction === "in" && /^(Chat|Shout|Whisper)$/.test(message.name) && message.values?.userId === ext.game.me?.index;
ext.packets.intercept("*", "*", (message) => {
  if (own || mine(message)) return;
  for (const rule of state.rules) {
    if (!rule.on) continue;
    const when = parseWhen(rule.when);
    if (!when || when.side !== message.direction || when.name.toLowerCase() !== String(message.name).toLowerCase()) continue;
    if (rule.contains && !message.toExpression().toLowerCase().includes(rule.contains.toLowerCase())) continue;
    fire(rule, message);
  }
});

ext.listen(window, "keydown", (event) => {
  if (event.repeat || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return;
  const combo = comboOf(event).toLowerCase();
  for (const rule of state.rules) {
    const when = parseWhen(rule.when);
    if (rule.on && when?.side === "key" && when.name.toLowerCase() === combo) fire(rule);
  }
});

const add = () => {
  if (!parseWhen(state.when)) return ext.ui.toast("When is in:Name, out:Name or key:Combo, like key:Ctrl+1.");
  if (!state.then.trim().startsWith("{")) return ext.ui.toast("Then is a packet, like {out:AvatarExpression}{i:1}.");
  const id = Math.max(0, ...state.rules.map((rule) => rule.id)) + 1;
  state.rules = [...state.rules, { id, on: true, when: state.when.trim(), contains: state.contains.trim(), then: state.then.trim(), delay: Number(state.delay) || 0, count: 0 }];
  save();
};
const picked = () => state.rules.find((rule) => rule.id === state.picked) ?? null;
const change = (fn) => {
  const rule = picked();
  if (!rule) return;
  fn(rule);
  state.rules = [...state.rules];
  save();
};

const view = ext.ui.window({ title: "Packet triggers", width: 560, watch: state }, (ui) => [
  ui.table({
    height: 150,
    columns: [["on", "", 0.08], ["when", "When", 0.3], ["then", "Then", 0.46], ["count", "Ran", 0.16]],
    rows: () => state.rules,
    key: (rule) => `${rule.id}:${rule.on}:${rule.count ?? 0}`,
    format: (rule, column) => ({
      on: rule.on ? "on" : "off",
      when: rule.contains ? `${rule.when} "${rule.contains}"` : rule.when,
      then: rule.then,
      count: String(rule.count ?? 0),
    })[column],
    onSelect: (rule) => (state.picked = rule?.id ?? null),
  }),
  ui.row(
    ui.button("Turn on or off", () => change((rule) => (rule.on = !rule.on)), { width: 130, disabled: () => !picked() }),
    ui.button("Remove", () => {
      state.rules = state.rules.filter((rule) => rule.id !== state.picked);
      state.picked = null;
      save();
    }, { red: true, width: 100, disabled: () => !picked() }),
  ),
  ui.separator(),
  ui.row(ui.input("When", state.ref("when")), ui.input("Containing", state.ref("contains"))),
  ui.input("Then", state.ref("then")),
  ui.row(ui.number("After ms", state.ref("delay"), { min: 0, max: 60000, step: 100 }), ui.button("Add", add, { green: true, width: 100 })),
]);

ext.ui.command(":triggers", () => view.open());
ext.ui.menu("Packet triggers", () => view.open());
