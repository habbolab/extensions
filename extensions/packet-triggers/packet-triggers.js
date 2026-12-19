const ext = oc.extension();
const MIN_GAP = 250;
const rules = ext.list("rules", { persist: true });
rules.remove((rule) => !(rule && Number.isFinite(rule.id) && typeof rule.when == "string" && typeof rule.then == "string"));
const state = ext.state({ picked: null, when: "in:Chat", contains: "", then: "", delay: 0 });
const last = new Map();
let own = false;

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
const TOKEN = /\{([a-z]+):((?:"(?:[^"\\]|\\.)*")|[^}]*)\}/g;
const PLAIN = { x: /^[0-9a-f ]*$/i, in: /^\w+$/, out: /^\w+$/, h: /^\w+$/ };
const fillIn = (text, message) => {
  if (!message || !text.includes("$")) return text;
  let values = null;
  const valueOf = (key) => {
    if (/^\d+$/.test(key)) return message.parts?.[Number(key) - 1]?.[1];
    values ??= ext.packets.plain(message.values) ?? {};
    const found = pick(values, key);
    return found == null || typeof found == "object" ? undefined : found;
  };
  const sub = (raw, kind, escape) => raw.replace(/\$(\d+|[A-Za-z_][\w.]*)/g, (whole, key) => {
    const found = valueOf(key);
    if (found === undefined) return whole;
    const value = found instanceof Uint8Array ? oc.Packet.hex(found, "") : String(found);
    if (escape) return escape(value);
    if (!(PLAIN[kind] ?? /^(-?\d+(\.\d+)?|true|false)$/).test(value)) throw new Error(`$${key} does not fit {${kind}:}`);
    return value;
  });
  return text.replace(TOKEN, (token, kind, raw) => {
    if (!raw.includes("$")) return token;
    const value = raw.trim();
    if (kind === "s" && value.startsWith('"')) return `{s:${sub(value, kind, (part) => JSON.stringify(part).slice(1, -1))}}`;
    if (kind === "s") return `{s:${JSON.stringify(sub(value, kind, (part) => part))}}`;
    return `{${kind}:${sub(value, kind)}}`;
  });
};

const fire = (rule, message = null) => {
  const now = Date.now();
  if (now - (last.get(rule.id) ?? 0) < MIN_GAP) return;
  last.set(rule.id, now);
  let text;
  try {
    text = fillIn(rule.then, message);
  } catch (error) {
    return ext.fail(error, `the trigger ${rule.when}`);
  }
  ext.setTimeout(() => {
    own = true;
    try {
      if (text.trim().startsWith("{in:")) ext.packets.inject(text);
      else ext.packets.send(text);
      rules.update(rule, { count: (rule.count ?? 0) + 1 });
    } catch (error) {
      ext.fail(error, `the trigger ${rule.when}`);
    } finally {
      own = false;
    }
  }, Math.max(0, Number(rule.delay) || 0));
};

const mine = (message) => message.direction === "in" && /^(Chat|Shout|Whisper)$/.test(message.name) && message.values?.userId === ext.game.me?.index;
ext.packets.intercept("*", "*", (message) => {
  if (own || mine(message)) return;
  for (const rule of rules) {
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
  for (const rule of rules) {
    const when = parseWhen(rule.when);
    if (rule.on && when?.side === "key" && when.name.toLowerCase() === combo) fire(rule);
  }
});

const add = () => {
  if (!parseWhen(state.when)) return ext.ui.toast("When is in:Name, out:Name or key:Combo, like key:Ctrl+1.");
  if (!state.then.trim().startsWith("{")) return ext.ui.toast("Then is a packet, like {out:AvatarExpression}{i:1}.");
  const id = Math.max(0, ...rules.map((rule) => rule.id)) + 1;
  rules.push({ id, on: true, when: state.when.trim(), contains: state.contains.trim(), then: state.then.trim(), delay: Number(state.delay) || 0, count: 0 });
};
const remove = () => {
  rules.remove(state.picked);
  state.picked = null;
};

ext.ui.window({ title: "Packet triggers", width: 560, watch: state, command: ":triggers", menu: true }, (ui) => [
  ui.table({
    height: 150,
    columns: [
      { label: "", value: (rule) => (rule.on ? "on" : "off"), width: 0.08 },
      { label: "When", value: (rule) => (rule.contains ? `${rule.when} "${rule.contains}"` : rule.when), width: 0.3 },
      { label: "Then", value: "then", width: 0.46 },
      { label: "Ran", value: (rule) => rule.count ?? 0, width: 0.16 },
    ],
    rows: rules,
    key: (rule) => rule.id,
    selected: state.ref("picked"),
  }),
  ui.row(
    ui.button("Turn on or off", () => rules.update(state.picked, (rule) => ({ on: !rule.on })), { width: 130, disabled: () => !state.picked }),
    ui.button("Remove", remove, { kind: "red", width: 100, disabled: () => !state.picked }),
  ),
  ui.separator(),
  ui.row(ui.input("When", state.ref("when")), ui.input("Containing", state.ref("contains"))),
  ui.input("Then", state.ref("then")),
  ui.row(ui.number("After ms", state.ref("delay"), { min: 0, max: 60000, step: 100 }), ui.button("Add", add, { kind: "green", width: 100 })),
]);
