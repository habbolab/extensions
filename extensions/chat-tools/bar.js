const ext = oc.extension();
const { COLOURS, SIGNS, options, chatField, change, put, wrap, colour, clear, paint, leadOf } = ext.parts;
const { node, background, label, variable } = ext.ui.xml;

const STYLES = [["b", "B", "Bold", "bold"], ["i", "I", "Italic", "italic"], ["u", "U", "Underline", "underline"]];
const CELL = 19;
const WIDE = { "¬": 30, "\u2014": 22, "µ": 21, "†": 22 };
const ROW = 24;
const GAP = 4;
const SETTLE = 350;

const messages = new WeakSet();
ext.wrap("MessageEditorPreset", "setupPreset", function (next, ...args) {
  const result = next(...args);
  if (this._compactEditor?._textField) messages.add(this._compactEditor._textField);
  return result;
});

const region = (x, w, name, inside) => node("region", { x, y: 0, width: w, height: ROW, params: 17, style: 3, name, treshold: 0 }, inside);
const swatch = (x, name, fill) => region(x, 17, name, background(2, 5, 14, 14, "ff000000", "", background(1, 1, 12, 12, `ff${fill}`)));
const letter = (x, w, name, caption, style = "") =>
  region(x, w, name, node("text", { x: 0, y: 3, width: w, height: 19, params: 16, style: 0, caption }, "", variable("auto_size", "center", "String") + variable("font_size", "14", "uint") + variable("text_color", "0x222222", "hex") + (style ? variable(style, "true", "Boolean") : "")));

// What works in a field: chat knows a colour for the line, the messages of wired know tags, every other text only signs.
const ROWS = {
  chat: () => [[...paints(), ...signs()]],
  message: () => [[...styles(), ...paints()], signs()],
  text: () => [signs()],
};
const styles = () => STYLES.map(([tag, caption, , style]) => [17, (x) => letter(x, 17, `style_${tag}`, caption, style)]);
const paints = () => [["", "", "ffffff"], ...COLOURS].map(([name, , fill]) => [18, (x) => swatch(x, `paint_${name || "none"}`, fill)]).concat([[6, () => ""]]);
const signs = () => SIGNS.map(([sign], at) => [WIDE[sign] ?? CELL, (x, w) => letter(x, w, `sign_${at}`, sign)]);

const layout = (kind) => {
  const rows = ROWS[kind]();
  const width = Math.max(...rows.map((row) => row.reduce((sum, [w]) => sum + w, 0))) + 16;
  const cells = rows.map((row, at) => {
    let x = 8;
    return `<container x="0" y="${at * ROW + 1}" width="${width}" height="${ROW}" params="16" style="3"><children>${row.map(([w, draw]) => draw((x += w) - w, w)).join("")}</children></container>`;
  });
  return node("border", { x: 0, y: 0, width, height: rows.length * ROW + 4, params: 1, style: 8, name: "chat_tools_bar", color: "0x0e5e5e5" }, cells.join(""));
};

const kindOf = (field) => {
  if (!field || field.disposed || !field.editable) return "";
  if (field === chatField()) return options.bar ? "chat" : "";
  if (!options.wired || field.name !== "field" || field.parent?.name !== "input_template" || field.restrict || field.displayAsPassword) return "";
  // The big editor of the client has buttons for tags of its own.
  if (frameOf(field)?.findChildByName("bold_button")) return "text";
  return messages.has(field) || field.inputTextFilter ? "message" : "text";
};
const frameOf = (field) => {
  let at = field;
  while (at?.parent?.parent) at = at.parent;
  return at;
};

let bar = null;
let field = null;
let kind = "";
let wanted = null;
let since = 0;

const drop = () => {
  if (bar && !bar.disposed) {
    bar.parent?.removeChild(bar);
    bar.dispose();
  }
  bar = field = null;
  kind = "";
};
ext.own(drop);

const views = () => {
  for (let at = chatField(); at; at = at.parent) if (at.name === "bubblecont") return { box: at, window: at.parent };
  return null;
};
const place = () => {
  if (kind === "chat") {
    const chat = views();
    const line = chat.box.findChildByName("chat_input_container");
    bar.x = Math.max(0, Math.min(chat.box.x + 11, chat.window.width - bar.width));
    bar.y = chat.box.y + line.y - bar.height - GAP;
    return;
  }
  const frame = frameOf(field);
  const below = frame.y + frame.height + GAP;
  const chat = views();
  const end = chat?.window.visible ? chat.box.y + chat.box.findChildByName("chat_input_container").y : innerHeight;
  bar.x = Math.max(0, Math.min(frame.x + Math.round((frame.width - bar.width) / 2), innerWidth - bar.width));
  bar.y = below + bar.height <= end ? below : Math.max(0, frame.y - bar.height - GAP);
};

let modes = { whisper: ":tell", others: [":shout", ":speak"] };
ext.wrap("RoomChatInputView", "setInputFieldFocus", function (next, ...args) {
  modes = { whisper: this._chatModeIdWhisper, others: [this._chatModeIdShout, this._chatModeIdSpeak] };
  return next(...args);
});

const edit = (run) => {
  if (!field || field.disposed) return;
  const { text, selectionBeginIndex: from, selectionEndIndex: to } = field;
  field.focus();
  // The words the empty chat input shows are gone once it has the focus.
  const before = field.text === text ? { text, from, to } : { text: field.text, from: field.text.length, to: field.text.length };
  const after = run(before);
  const filter = field.inputTextFilter;
  const fits = (!field.maxChars || after.text.length <= Math.max(field.maxChars, before.text.length)) && (!filter || filter(after.text) === after.text);
  if (fits) change(field, after);
  const broken = field.multiline && field.maxLines > 0 && field.numLines > field.maxLines;
  if (broken) change(field, before);
  if (!fits || broken) ext.ui.toast("That does not fit");
};
const painter = (name) => (kind === "chat" ? (text) => paint(text, name, leadOf(text.text, modes)) : name ? (text) => colour(text, name) : clear);

const wire = () => {
  const { CLICK, DOWN } = oc.class("WindowMouseEvent");
  const on = (name, tip, run) => {
    const cell = bar.findChildByName(name);
    if (!cell) return;
    cell.toolTipCaption = tip;
    cell.addEventListener(DOWN, ext.guard(() => (since = Date.now()), name));
    cell.addEventListener(CLICK, ext.guard(() => {
      since = Date.now();
      edit(run());
    }, name));
  };
  for (const [tag, , tip] of STYLES) on(`style_${tag}`, tip, () => (text) => wrap(text, tag));
  for (const [name, tip] of [["", kind === "chat" ? "No colour" : "Clear"], ...COLOURS]) on(`paint_${name || "none"}`, tip, () => painter(name));
  SIGNS.forEach(([sign, tip], at) => on(`sign_${at}`, tip, () => (text) => put(text, sign)));
};

const show = (next) => {
  const shape = kindOf(next);
  if (next === field && shape === kind && bar && !bar.disposed) return;
  drop();
  if (!shape) return;
  const home = shape === "chat" ? views() : null;
  if (shape === "chat" && !home?.box.findChildByName("styles")) return;
  [field, kind] = [next, shape];
  bar = ext.ui.build(layout(shape));
  // Below the menus of the chat input, so they open over it.
  if (home) home.window.addChildAt(bar, home.window.getChildIndex(home.box) + 1);
  else ext.ui.desktop().addChild(bar);
  wire();
};

ext.wrap("TextFieldController", "focus", function (next, ...args) {
  if (this !== wanted) [wanted, since] = [this, Math.max(since, Date.now() - SETTLE + 60)];
  return next(...args);
});
// Clicking the bar moves the focus for a moment, so it only follows once that is over.
const follow = ext.guard(() => {
  if (bar?.disposed || field?.disposed) drop();
  if (Date.now() - since < SETTLE) return;
  const chat = chatField();
  show(wanted && !wanted.disposed && wanted.focused ? wanted : chat?.focused ? chat : null);
  if (bar) place();
}, "the bar");
ext.setInterval(follow, 60);
options.watch(follow);

ext.parts = { ...ext.parts, bar: () => bar };
