const ext = oc.extension();
const { xml, INK, View, cut, rules, seen, parseWhen, comboOf, does, fire, faultOf, moreOf } = ext.parts;
const { about, field, action, table, menu, heading, line, CARD } = xml;

const SIDES = [["in", "A packet arrives"], ["out", "A packet is sent"], ["key", "A key is pressed"], ["command", "I say a command"], ["chat", "Somebody says"]];
const HINTS = { in: "Message", out: "Message", key: "Ctrl+1", command: ":hello", chat: "Words, or nothing for everything" };
const TESTS = [["has", "contains"], ["is", "is"], ["not", "is not"], ["more", "is more than"], ["less", "is less than"]];
const DOES = [["send", "Send a packet"], ["block", "Block it"], ["replace", "Change its fields"], ["say", "Say a line"], ["note", "Show a note"]];
const THEN = { send: "{out:AvatarExpression}{i:1}", block: "", replace: "text = hello, styleId = 3", say: "Hi $user", note: "$user: $text" };
const OF = [["when", "What sets it off"], ["then", "What is sent"]];
const SHORT = 400;
const NEW = { id: 0, side: "in", name: "", field: "", how: "has", value: "", does: "send", then: "", delay: "" };

const state = ext.state({ page: "list", find: "", picked: 0, of: "when", part: "", listening: false, ...NEW });
const isPacket = (side) => side === "in" || side === "out";
const hasMessage = (side) => isPacket(side) || side === "chat";
const labelOf = (choices, value) => choices.find(([key]) => key === value)?.[1] ?? "";

const whenOf = (rule) => {
  const { side, name } = parseWhen(rule.when) ?? {};
  return { in: `${name} arrives`, out: `${name} is sent`, key: `${name} is pressed`, command: `I say ${name}`, chat: name === "*" ? "Somebody says something" : `Somebody says "${name}"` }[side] ?? rule.when;
};
const onlyOf = (rule) => [rule.contains && `contains "${rule.contains}"`, rule.field && `${rule.field} ${labelOf(TESTS, rule.how)} "${rule.value}"`].filter(Boolean).join(" and ");
const doesOf = (rule) => {
  const [, way, name] = /^\{(in|out):(\w+)\}/.exec(rule.then.trim()) ?? [];
  if (does(rule) === "send") return name ? `${way === "in" ? "Show" : "Send"} ${name}` : rule.then;
  return { block: "Block it", replace: `Change ${rule.then}`, say: `Say "${rule.then}"`, note: `Note "${rule.then}"` }[does(rule)];
};
const found = () => {
  const word = state.find.trim().toLowerCase();
  return rules.filter((rule) => [whenOf(rule), onlyOf(rule), doesOf(rule), rule.then].some((text) => text.toLowerCase().includes(word)));
};
const chosen = () => rules.find((rule) => rule.id === state.picked) ?? found()[0];

const edit = (rule) => {
  const { side, name } = (rule && parseWhen(rule.when)) ?? NEW;
  Object.assign(state, NEW, { of: "when", part: "", listening: false }, rule && {
    id: rule.id, side, name: side === "chat" && name === "*" ? "" : name, does: does(rule), then: rule.then, delay: String(rule.delay || ""),
    field: rule.field ?? "", how: rule.field ? rule.how : "has", value: rule.field ? rule.value : (rule.contains ?? ""),
  });
  for (const name of ["name", "field", "value", "then", "delay"]) view.fill(name, state[name]);
  view.go("edit");
};
const back = () => {
  state.listening = false;
  view.go("list");
};
const draft = () => {
  const { side, field, how, value } = state;
  const name = (isPacket(side) && exact({ way: side, name: state.name.trim() })) || state.name.trim();
  const tests = hasMessage(side) && (field.trim() || value.trim());
  const word = side === "command" && name && !name.startsWith(":") ? `:${name}` : side === "chat" ? name || "*" : name;
  return {
    when: `${side}:${word}`,
    contains: tests && !field.trim() ? value.trim() : "",
    field: tests ? field.trim() : "",
    how,
    value: tests ? value.trim() : "",
    does: state.does,
    then: state.does === "block" ? "" : state.then.trim(),
    delay: Math.min(60_000, Math.max(0, Number(state.delay) || 0)),
  };
};
const save = () => {
  const rule = draft();
  const fault = faultOf(rule);
  if (fault) return ext.ui.toast(fault);
  if (state.id) rules.update((one) => one.id === state.id, rule);
  else {
    state.id = Math.max(0, ...rules.map(({ id }) => id)) + 1;
    rules.push({ id: state.id, on: true, count: 0, ...rule });
  }
  state.picked = state.id;
  back();
};
const remove = async (rule) => {
  if (await ext.ui.confirm(`Remove the trigger "${whenOf(rule)}"?`, { yes: "Remove" })) rules.remove(rule);
};

// The table below the form: the fields of a message, or while its name is typed, the messages it can be.
const target = () => {
  if (state.does === "send" && (state.of === "then" || !hasMessage(state.side))) {
    const [, way = "out", name = ""] = /^\{(in|out):(\w*)/.exec(state.then.trim()) ?? [];
    return { way, name, then: true };
  }
  if (state.side === "chat") return { way: "in", name: "Chat" };
  return isPacket(state.side) ? { way: state.side, name: state.name.trim() } : null;
};
const known = () => (known.names ??= Object.fromEntries(Object.entries(ext.packets.names()).map(([way, names]) => [way, Object.keys(names).sort((a, b) => a.localeCompare(b))])));
const exact = (at) => at && known()[at.way].find((name) => name.toLowerCase() === at.name.toLowerCase());
const messages = (at) => known()[at.way].filter((name) => name.toLowerCase().includes(at.name.toLowerCase())).map((name) => ({ name, seen: seen.has(`${at.way}:${name}`) }));
const KINDS = { string: "text", number: "number", boolean: "true or false", object: "list" };
const fieldsOf = (way, name) => {
  const message = seen.get(`${way}:${name}`);
  const values = message ? { ...ext.packets.plain(message.values), ...moreOf(message) } : {};
  const names = [...new Set([...(ext.packets.structure(name, way)?.fields ?? []), ...(state.side === "chat" ? ["user"] : []), ...Object.keys(values)])];
  return names.map((name) => ({ name, kind: values[name] == null ? "" : KINDS[typeof values[name]], last: values[name] == null ? "" : typeof values[name] == "object" ? JSON.stringify(values[name]) : String(values[name]) }));
};
const put = (name, value) => {
  state[name] = value;
  view.fill(name, value);
};
const pickMessage = (name) => {
  const at = target();
  if (!at?.then) return put("name", name);
  const message = seen.get(`${at.way}:${name}`)?.toExpression() ?? "";
  put("then", message && message.length < SHORT ? message : `{${at.way}:${name}}`);
};
const insert = () => {
  const gap = state.then && !/\s$/.test(state.then) ? " " : "";
  if (state.does === "replace") put("then", `${state.then.trim()}${state.then.trim() ? ", " : ""}${state.part} = `);
  else put("then", `${state.then}${state.does === "send" ? "" : gap}$${state.part}`);
};

ext.listen(window, "keydown", (event) => {
  if (!state.listening || !view.isOpen || state.side !== "key" || ["Control", "Meta", "Alt", "Shift"].includes(event.key)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  state.listening = false;
  put("name", comboOf(event));
}, true);

const list = {
  xml: (w, h) =>
    about(0, 0, w, "rule", "none") +
    field(0, CARD + 8, w - 128, "find", "Search") +
    action(w - 120, CARD + 8, 120, "new", "New trigger", "green") +
    table(0, CARD + 40, w, h - CARD - 40, "rules"),
  setUp(view) {
    view.table("rules", [
      ["", (rule) => (rule.on ? "On" : "Off"), 0.07],
      ["When", whenOf, 0.29],
      ["Only if", onlyOf, 0.24],
      ["Does", doesOf, 0.31],
      ["Ran", (rule) => rule.count ?? 0, 0.09],
    ], (rule) => rule.id, (rule) => (state.picked = rule.id));
    view.typed("find", (words) => (state.find = words));
    view.onClick("new", () => edit(null));
  },
  draw(view) {
    const rule = chosen();
    view.tables.rules.show(found(), rule);
    if (!rule) return view.card("rule", { title: rules.length ? "Nothing found" : "No triggers" });
    view.card("rule", {
      title: whenOf(rule),
      from: onlyOf(rule) && `Only if ${rule.field ? onlyOf(rule) : `it ${onlyOf(rule)}`}`,
      status: rule.on ? "On" : "Off",
      tone: rule.on ? INK.green : INK.grey,
      counts: doesOf(rule),
      line: [rule.count ? `Ran ${rule.count} time${rule.count === 1 ? "" : "s"}` : "Not run yet", rule.delay && `after ${rule.delay} ms`].filter(Boolean).join(", "),
      buttons: [["Edit", () => edit(rule)], [rule.on ? "Turn off" : "Turn on", () => rules.update(rule, { on: !rule.on })], ["Remove", () => remove(rule)]],
    });
  },
};

const form = {
  xml: (w, h) =>
    heading(4, 2, "When") + menu(0, 21, 170, "side") + field(178, 21, w - 178, "name", "Message") + action(w - 110, 20, 110, "listen", "") +
    heading(4, 54, "Only if") + field(0, 73, 170, "field", "Field, or nothing for all") + menu(178, 73, 130, "how") + line(4, 76, 100, "always") + field(316, 73, w - 316, "value", "Value") +
    heading(4, 106, "Do") + menu(0, 125, 170, "does") + field(178, 125, w - 178, "then", " ") +
    heading(4, 162, "Wait", "wait") + field(44, 159, 70, "delay", "0") + line(120, 162, 30, "ms") +
    action(w - 316, 158, 100, "try", "Try") + action(w - 208, 158, 100, "back", "Back") + action(w - 100, 158, 100, "save", "Save", "green") +
    menu(0, 194, 170, "of") + line(4, 198, w - 460, "about", { ink: INK.small, bold: true }) +
    action(w - 268, 193, 130, "insert", "Use in Do") + action(w - 130, 193, 130, "test", "Use in Only if") +
    table(0, 224, w, h - 224, "fields") + table(0, 224, w, h - 224, "messages"),
  setUp(view) {
    for (const name of ["name", "field", "value", "then", "delay"]) view.typed(name, (words) => (state[name] = words));
    view.menu("side", SIDES, state.ref("side"));
    view.menu("how", TESTS, state.ref("how"));
    view.menu("does", DOES, {
      get: () => state.does,
      set: (next) => {
        if (![next, state.does].every((one) => one === "say" || one === "note")) put("then", "");
        state.does = next;
      },
    });
    view.menu("of", OF, state.ref("of"));
    view.table("fields", [["Field", (item) => item.name, 0.3], ["Kind", (item) => item.kind, 0.18], ["Last seen", (item) => item.last, 0.52]], (item) => item.name, (item) => (state.part = item.name));
    view.table("messages", [["Message", (item) => item.name, 0.7], ["Seen", (item) => (item.seen ? "Yes" : ""), 0.3]], (item) => item.name, (item) => pickMessage(item.name));
    view.onClick("listen", () => (state.listening = !state.listening));
    view.onClick("test", () => put("field", state.part));
    view.onClick("insert", insert);
    view.onClick("back", back);
    view.onClick("save", save);
    view.onClick("try", () => {
      const rule = draft();
      const fault = faultOf(rule);
      if (fault) return ext.ui.toast(fault);
      const message = hasMessage(state.side) ? (seen.get(state.side === "chat" ? "in:Chat" : rule.when) ?? null) : null;
      fire({ ...rule, id: "try", delay: 0 }, message, message ? moreOf(message) : {});
    });
  },
  draw(view) {
    const { side, listening } = state;
    const sends = state.does === "send";
    const passes = state.does === "block" || state.does === "replace";
    const at = target();
    const name = exact(at);
    view.write("name_hint", HINTS[side]);
    view.write("then_hint", THEN[state.does]);
    view.write("ms", "ms");
    view.show("listen", side === "key");
    view.write("listen", listening ? "Waiting" : "Press a key");
    // The border of a field has no name of its own, so it is reached through what is in it.
    const input = view.find("name");
    input.parent.width = view.w - (side === "key" ? 296 : 178);
    input.width = input.parent.width - 12;
    view.show("how", hasMessage(side));
    for (const part of ["field", "value"]) view.find(part).parent.visible = hasMessage(side);
    view.write("always", hasMessage(side) ? "" : "Always");
    view.find("then").parent.visible = state.does !== "block";
    for (const part of ["wait", "ms", "try"]) view.show(part, !passes);
    view.find("delay").parent.visible = !passes;
    const fields = name ? fieldsOf(at.way, name) : [];
    const part = !at?.then && fields.find((item) => item.name === state.part);
    view.show("of", sends && hasMessage(side));
    view.show("test", Boolean(part));
    view.show("insert", Boolean(part) && state.does !== "block");
    view.find("about").x = sends && hasMessage(side) ? 180 : 4;
    view.write("about", name ? `Fields of ${name}` : at ? "Messages" : "", view.w - 460);
    view.show("fields_well", Boolean(name));
    view.show("messages_well", Boolean(at) && !name);
    if (name) view.tables.fields.show(fields, part || null);
    else if (at) view.tables.messages.show(messages(at));
  },
};

const view = new View({
  id: "packet_triggers",
  title: "Packet triggers",
  pages: { list, edit: form },
  head: (page) => (page === "edit" ? [state.id ? "Edit trigger" : "New trigger", faultOf(draft()) ? "" : cut(`${whenOf(draft())}: ${doesOf(draft())}`, 600)] : ["Packet triggers", `${rules.length} trigger${rules.length === 1 ? "" : "s"}, ${rules.filter(({ on }) => on).length} on`]),
  watch: [state, rules],
  command: ":triggers",
});
ext.parts = { ...ext.parts, view, state };
