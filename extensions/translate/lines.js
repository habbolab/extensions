const ext = oc.extension();
const { options, ask, peek, able } = ext.parts;

const LONGEST = 100;
const FRESH = 20000;
const COLOUR = /^@(?:red|orange|yellow|green|cyan|blue|purple|pink)@ ?/;
const TAGS = /\[\/?(?:[abiu]|red|orange|yellow|green|cyan|blue|purple|pink)\]/gi;

const lines = ext.list("lines", { max: 100 });
let count = 0;
const note = ({ name }, said, { text = "", from = "", problem = "" }) => lines.push({ id: ++count, name, said, translated: text, from, problem });

const isWords = (text) => /\p{L}{2}/u.test(text);
const plainOf = (raw, html) => {
  const text = html ? raw.replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : raw;
  return text.replace(COLOUR, "").replace(TAGS, " ").replace(/\s+/g, " ").trim();
};
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const shown = (raw, translated, html, show = options.show) => {
  const words = html ? escape(translated) : translated;
  if (show === "both") return `${raw}\n${words}`;
  return show === "only" ? (COLOUR.exec(raw)?.[0] ?? "") + words : raw;
};

const SAID = [0, 1, 2];
const whoSays = (chat, item) => {
  if (!SAID.includes(item.chatType) || item.forcedUserName != null || item.forcedFigure != null) return null;
  const style = chat.chatStyleLibrary?.getStyle(item.style);
  if (!style) return null;
  const user = ext.game.room?.users.find(({ index }) => index === item.userId);
  if (style.isNotification || item.hideUsername || !user) return options.wired ? { name: "Wired", html: style.allowHTML } : null;
  if (user.kind === "user" ? user.id === ext.game.me?.id : !options[`${user.kind}s`]) return null;
  return { name: user.name, html: style.allowHTML };
};

// How the client drew each bubble, to draw it once more with the translation in it.
const drawn = new WeakMap();
ext.wrap("PooledChatBubble", "recreate", function (next, ...args) {
  drawn.set(this, args);
  return next(...args);
});
const redraw = (chat, item) => {
  const stage = chat._chatFlowStage;
  const at = stage?._bubbles.findIndex((entity) => entity._visualization?._chatItem === item) ?? -1;
  if (at < 0) return;
  const old = stage._bubbles[at];
  const bubble = old._visualization;
  if (bubble.readyToRecycle) return;
  const { _faceBitmapData: face, _style: style } = bubble;
  const before = old.visualRect.clone();
  bubble.unregister();
  Object.assign(bubble, { chatItem: item, style, face });
  bubble.recreate(...drawn.get(bubble));
  bubble.visible = true;
  const wide = stage._lineByLineMode || bubble.width >= stage.MINIMUM_COLLIDER_WIDTH;
  const entity = new (oc.class(wide ? "ChatBubbleSimulationEntity" : "ChatBubbleSimulationWithLimitedWideRect"))(bubble, stage._lineByLineMode);
  const { width, height } = entity.visualRect;
  const { x = 0, y = 0 } = bubble.overlap ?? {};
  // It grows up from where it was, and pushes the older ones away as a new line does.
  entity.initializePosition(before.x + Math.round((before.width - width) / 2) - x, before.y + before.height - height - y);
  stage._bubbles[at] = entity;
  entity.syncToVisualization(true);
};
const rewrite = (chat, item, entry) => {
  const history = chat._chatHistoryBuffer;
  const at = history?._entries.indexOf(entry) ?? -1;
  if (at < 0) return;
  history._entries[at] = chat._chatBubbleFactory.getHistoryLineEntry(item);
  const view = chat._chatHistoryScrollView;
  if (view?.isActive) view.activateView();
  entry.bitmap.dispose();
};

ext.wrap("HabboFreeFlowChat", "insertChat", function (next, item) {
  const who = options.show === "off" || !able() ? null : whoSays(this, item);
  const raw = item.text;
  const said = who ? plainOf(raw, who.html) : "";
  if (!isWords(said)) return next(item);
  const to = options.read;
  const known = peek(said, to);
  if (known) {
    if (!known.same) {
      note(who, said, known);
      item.text = shown(raw, known.text, who.html);
    }
    return next(item);
  }
  next(item);
  const entry = this._chatHistoryBuffer?._entries.at(-1);
  const since = Date.now();
  ask(said, to, options.speak).then(ext.guard((result) => {
    if (result.same) return;
    note(who, said, result);
    if (options.show === "window" || options.show === "off" || Date.now() - since > FRESH) return;
    item.text = shown(raw, result.text, who.html);
    this.fixHtml(item, this.chatStyleLibrary.getStyle(item.style));
    redraw(this, item);
    if (entry && !entry.disposed) rewrite(this, item, entry);
  }, "a translation"), (error) => note(who, said, { problem: error.message }));
});

// What you say yourself is put in the input first. The next Enter says it.
const leadOf = (text, whisper, others) => {
  const [first, name] = text.split(" ", 2);
  if (first === whisper) return name && text.startsWith(`${first} ${name} `) ? `${first} ${name} ` : null;
  if (others.includes(first)) return `${first} `;
  return /^[:;.]\S/.test(text) ? null : "";
};
const fitted = (text, most) => {
  if (text.length <= most) return text;
  const short = text.slice(0, most + 1);
  return short.slice(0, short.lastIndexOf(" ") > most / 2 ? short.lastIndexOf(" ") : most).trimEnd();
};
let ready = false;
let waiting = "";
ext.wrap("RoomChatInputView", "sendChatFromInputField", function (next, ...rest) {
  const field = this._inputField;
  if (!field || this._showingPlaceholderText || this._isGameSession || !field.text) return next(...rest);
  let typed = field.text;
  // A phrase of Chat tools is written out first, so it is what gets translated.
  const tools = options.own && options.speak !== options.read ? oc.sdk?.contexts.get("chat-tools")?.parts : null;
  const phrase = tools?.phraseFor?.(typed);
  if (phrase) {
    typed = field.text = phrase.text;
    field.setSelection(typed.length, typed.length);
    field.requestChangeEvent();
    if (tools.options.onPhrase === "fill") return;
  }
  const command = /^:t\s+(\S.*)$/i.exec(typed)?.[1];
  const lead = command ? "" : leadOf(typed, this._chatModeIdWhisper, [this._chatModeIdShout, this._chatModeIdSpeak]);
  const words = command ?? (lead === null ? "" : typed.slice(lead.length));
  const colour = COLOUR.exec(words)?.[0] ?? "";
  const said = words.slice(colour.length).trim();
  if (!command && (!options.own || ready || options.speak === options.read || !isWords(said))) {
    ready = false;
    return next(...rest);
  }
  if (waiting === typed) return;
  waiting = typed;
  ask(said, options.speak, options.read, { mine: true }).then(ext.guard((result) => {
    if (field.disposed || field.text !== typed) return;
    const start = lead + colour;
    const text = start + fitted(result.text, LONGEST - colour.length);
    field.text = text;
    field.setSelection(text.length, text.length);
    field.requestChangeEvent();
    ready = true;
    if (text.length < start.length + result.text.length) ext.ui.toast("Too long, the end is left out");
  }, "what you say"), (error) => ext.ui.toast(`${error.message}, so nothing is said yet`)).finally(() => (waiting = ""));
});
ext.wrap("RoomChatInputView", "onInputChanged", function (next, ...args) {
  if (!this._inputField?.text) ready = false;
  return next(...args);
});

ext.parts = { ...ext.parts, lines, plainOf, shown, leadOf, fitted, isWords };
