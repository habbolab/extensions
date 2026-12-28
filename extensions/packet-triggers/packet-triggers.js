const ext = oc.extension();
const MIN_GAP = 250;
// A reaction to chat, and a line or a note, comes at most once a second, so two players with triggers can not flood a room.
const CHAT_GAP = 1000;
const CHAT = /^(Chat|Shout|Whisper)$/i;
const TALKS = /^\{out:(Chat|Shout|Whisper)(MessageComposer|Composer)?\}/i;
const rules = ext.list("rules", { persist: true });
rules.remove((rule) => !(rule && Number.isFinite(rule.id) && typeof rule.when == "string" && typeof rule.then == "string"));
const last = new Map();
const seen = new Map();
let own = false;

const parseWhen = (text) => {
  const [side, ...rest] = String(text).trim().split(":");
  const name = rest.join(":").trim();
  return ["in", "out", "key", "command", "chat"].includes(side) && name ? { side, name } : null;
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
const KEY = /\$(\d+|[A-Za-z_][\w.]*)/g;
const TOKEN = /\{([a-z]+):((?:"(?:[^"\\]|\\.)*")|[^}]*)\}/g;
const PLAIN = { x: /^[0-9a-f ]*$/i, in: /^\w+$/, out: /^\w+$/, h: /^\w+$/ };
// Reads values of a message by number or by name. `more` has what is not in the message itself.
const reader = (message, more = {}) => {
  let values = null;
  return (key) => {
    if (/^\d+$/.test(key)) return message?.parts?.[Number(key) - 1]?.[1];
    if (Object.hasOwn(more, key)) return more[key];
    values ??= ext.packets.plain(message?.values) ?? {};
    const found = pick(values, key);
    return found == null || typeof found == "object" ? undefined : found;
  };
};
const words = (found) => (found instanceof Uint8Array ? oc.Packet.hex(found, "") : String(found));
const fillText = (text, read) =>
  text.replace(KEY, (whole, key) => {
    const found = read(key);
    return found === undefined ? whole : words(found);
  });
const fillIn = (text, message, more) => {
  if (!message || !text.includes("$")) return text;
  const read = reader(message, more);
  const sub = (raw, kind, escape) => raw.replace(KEY, (whole, key) => {
    const found = read(key);
    if (found === undefined) return whole;
    const value = words(found);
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

const TESTS = {
  has: (found, value) => String(found).toLowerCase().includes(value.toLowerCase()),
  is: (found, value) => String(found).toLowerCase() === value.toLowerCase(),
  not: (found, value) => String(found).toLowerCase() !== value.toLowerCase(),
  more: (found, value) => Number(found) > Number(value),
  less: (found, value) => Number(found) < Number(value),
};
const passes = (rule, message, more) => {
  if (rule.contains && !message.toExpression().toLowerCase().includes(rule.contains.toLowerCase())) return false;
  if (!rule.field) return true;
  const found = reader(message, more)(rule.field);
  return found !== undefined && Boolean(TESTS[rule.how]?.(found, String(rule.value ?? "").trim()));
};

// text = "Hello, you", styleId = 3
const parseChanges = (text) => {
  const part = /\s*([A-Za-z_]\w*)\s*=\s*("(?:[^"\\]|\\.)*"|[^,"]*)\s*(?:,|$)/y;
  const found = [];
  while (part.lastIndex < text.trimEnd().length) {
    const [, name, raw] = part.exec(text) ?? [];
    if (!name) return null;
    try {
      found.push([name, raw.startsWith('"') ? JSON.parse(raw) : raw.trim()]);
    } catch {
      return null;
    }
  }
  return found.length ? found : null;
};
const changesFor = (text, message, more) => {
  const read = reader(message, more);
  const now = ext.packets.plain(message.values) ?? {};
  return Object.fromEntries((parseChanges(text) ?? []).map(([name, raw]) => {
    const value = fillText(raw, read);
    const kind = typeof now[name];
    if (!(name in now)) throw new Error(`${message.name} has no field ${name}`);
    if (kind === "string") return [name, value];
    if (kind === "number" && value.trim() && Number.isFinite(Number(value))) return [name, Number(value)];
    if (kind === "boolean" && /^(true|false)$/.test(value)) return [name, value === "true"];
    throw new Error(`${name} can not be "${value}"`);
  }));
};

const does = (rule) => rule.does ?? "send";
const gapOf = (rule) => {
  const { side, name } = parseWhen(rule.when) ?? {};
  const talk = side === "chat" || (side === "in" && CHAT.test(name)) || (does(rule) === "send" ? TALKS.test(rule.then.trim()) : true);
  return talk ? CHAT_GAP : MIN_GAP;
};
const ran = (rule) => rules.update(rule, { count: (rule.count ?? 0) + 1 });
// What is filled in comes from others: it may not become a command of the hotel that the trigger did not have.
const COMMAND = /\{s:\s*"?\s*:/;
const reaction = (rule, message, more) => {
  if (does(rule) === "send") {
    const text = fillIn(rule.then, message, more);
    if (/^\{out:(Chat|Shout)(MessageComposer|Composer)?\}/i.test(text.trim()) && COMMAND.test(text) && !COMMAND.test(rule.then)) throw new Error("what came in starts like a command, so it is not said");
    return () => (text.trim().startsWith("{in:") ? ext.packets.inject(text) : ext.packets.send(text));
  }
  const text = message ? fillText(rule.then, reader(message, more)) : rule.then;
  if (does(rule) === "note") return () => ext.ui.toast(text);
  if (text.trim().startsWith(":") && !rule.then.trim().startsWith(":")) throw new Error("what came in starts like a command, so it is not said");
  const room = ext.game.room?.id;
  return () => ext.game.room?.id === room && ext.game.say(text);
};
const fire = (rule, message = null, more = {}) => {
  const now = Date.now();
  if (now - (last.get(rule.id) ?? 0) < gapOf(rule)) return;
  last.set(rule.id, now);
  let run;
  try {
    run = reaction(rule, message, more);
  } catch (error) {
    return ext.fail(error, `the trigger ${rule.when}`);
  }
  ext.setTimeout(() => {
    // Turned off or removed while it was waiting.
    if (rule.id !== "try" && !(rule.on && rules.find((one) => one === rule))) return;
    own = true;
    try {
      run();
      ran(rule);
    } catch (error) {
      ext.fail(error, `the trigger ${rule.when}`);
    } finally {
      own = false;
    }
  }, Math.max(0, Number(rule.delay) || 0));
};
// Blocking and changing happen while the message passes, so there is no pause and no limit.
const PASSING = ["block", "replace"];
const change = (rule, message, more) => {
  try {
    if (does(rule) === "block") message.block();
    else message.replace(changesFor(rule.then, message, more));
    ran(rule);
  } catch (error) {
    ext.fail(error, `the trigger ${rule.when}`);
  }
};

const isTalk = (message) => message.direction === "in" && CHAT.test(message.name);
const mine = (message) => isTalk(message) && message.values?.userId === ext.game.me?.index;
const moreOf = (message) => (isTalk(message) ? { user: ext.game.room?.users.find(({ index }) => index === message.values?.userId)?.name ?? "" } : {});
const starts = ({ side, name }, message) => {
  if (side === "chat") return isTalk(message) && (name === "*" || String(message.values?.text ?? "").toLowerCase().includes(name.toLowerCase()));
  return side === message.direction && name.toLowerCase() === String(message.name).toLowerCase();
};
ext.packets.intercept("*", "*", (message) => {
  if (own) return;
  seen.set(`${message.direction}:${message.name}`, message);
  if (mine(message)) return;
  let more = null;
  for (const rule of rules) {
    const when = rule.on && parseWhen(rule.when);
    if (!when || !starts(when, message)) continue;
    more ??= moreOf(message);
    if (passes(rule, message, more)) (PASSING.includes(does(rule)) ? change : fire)(rule, message, more);
  }
});

const firing = (side, name, message) => {
  for (const rule of rules) {
    const when = rule.on && parseWhen(rule.when);
    if (when && when.side === side && when.name.toLowerCase() === name) fire(rule, message);
  }
};
ext.listen(window, "keydown", (event) => {
  if (event.repeat || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return;
  firing("key", comboOf(event).toLowerCase());
});

const commands = new Map();
const listen = () => {
  const wanted = new Set(rules.filter((rule) => rule.on).map((rule) => parseWhen(rule.when)).filter((when) => when?.side === "command").map(({ name }) => name.toLowerCase()));
  for (const [word, off] of commands) {
    if (wanted.has(word)) continue;
    off();
    commands.delete(word);
  }
  for (const word of wanted) {
    if (!commands.has(word)) commands.set(word, ext.ui.command(word, (text, parts) => firing("command", word, { values: { text }, parts: parts.map((part) => ["s", part]) })));
  }
};
rules.watch(listen);
listen();

// What is still wrong with a trigger, or nothing.
const faultOf = ({ when, does, then }) => {
  const { side, name } = parseWhen(when) ?? {};
  const [, way, packet] = /^\{(in|out):(\w+)\}/.exec(then) ?? [];
  if (!name) return "Fill in what sets it off";
  if ((side === "in" || side === "out") && ext.packets.id(name, side) < 0) return `There is no message ${name}`;
  if (PASSING.includes(does) && (side === "key" || side === "command")) return "Only a message can be blocked or changed";
  if (does === "send" && !packet) return "Write a packet like {out:AvatarExpression}{i:1}";
  if (does === "send" && ext.packets.id(packet, way) < 0) return `There is no message ${packet}`;
  if (does === "replace" && !parseChanges(then)) return "Write changes like text = hello, styleId = 3";
  return does !== "block" && !then ? "Fill in the text" : "";
};

ext.parts = { ...ext.parts, rules, seen, parseWhen, comboOf, does, fire, faultOf, moreOf };
