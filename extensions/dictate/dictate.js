const ext = oc.extension();

const LONGEST = 100;
const WARNING = "Your browser turns speech into text and may send the audio to its maker, such as Apple, Google or Microsoft. Use the microphone?";
const PROBLEMS = {
  "not-allowed": "The microphone is not allowed",
  "service-not-allowed": "Speech to text is not available here",
  "audio-capture": "No microphone found",
  "language-not-supported": "This language is not supported",
  network: "Speech to text could not be reached",
  "no-speech": "Nothing was heard",
};
const recognition = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

// What is in the input after the words that were heard, as far as a line can be.
const joined = (before, heard) => {
  const start = before && !before.endsWith(" ") ? `${before} ` : before;
  const text = `${start}${heard.replace(/\s+/g, " ").trim()}`;
  if (text.length <= LONGEST) return text;
  const short = text.slice(0, LONGEST + 1);
  return short.slice(0, Math.max(before.length, short.lastIndexOf(" "))).trimEnd();
};

const chatField = () => {
  const field = ext.game.room && ext.ui.desktop()?.findChildByName("chat_input");
  return field && !field.disposed ? field : null;
};
// The chat input takes a long text that comes at once for a paste, so it is told what is in it.
let input = null;
ext.wrap("RoomChatInputView", "setInputFieldFocus", function (next, ...args) {
  input = this;
  return next(...args);
});

let listening = null;
function stop() {
  const heard = listening;
  listening = null;
  heard?.abort();
  draw();
}

// Puts what you say in the chat input. Sending it is left to you.
function listen() {
  const field = chatField();
  if (!field) return ext.ui.toast("You are not in a room");
  field.focus();
  const before = field.text;
  let written = before;
  const heard = new (recognition())();
  Object.assign(heard, { lang: ext.settings.language || navigator.language, interimResults: true, continuous: false });
  heard.onresult = ext.guard(({ results }) => {
    if (listening !== heard) return;
    // Something typed meanwhile stays as it is.
    if (field.disposed || field.text !== written) return stop();
    written = joined(before, Array.from(results, (result) => result[0].transcript).join(""));
    if (input) input._lastInputText = written;
    field.text = written;
    field.setSelection(written.length, written.length);
  }, "what was heard");
  heard.onerror = ext.guard(({ error }) => {
    if (listening === heard && error !== "aborted") ext.ui.toast(PROBLEMS[error] ?? "Speech to text failed");
  }, "speech to text");
  heard.onend = ext.guard(() => {
    if (listening === heard) listening = null;
    draw();
  }, "speech to text");
  listening = heard;
  try {
    heard.start();
  } catch {
    listening = null;
    ext.ui.toast("Speech to text could not start");
  }
  draw();
}

let asking = false;
async function toggle() {
  if (listening) return stop();
  if (!recognition() || asking) return;
  if (!ext.storage.get("asked", false)) {
    asking = true;
    const yes = await ext.ui.confirm(WARNING, { title: "Dictate", yes: "Use it", no: "No" });
    asking = false;
    if (!yes) return;
    ext.storage.set("asked", true);
  }
  listen();
}

// The button left of the chat input.
let button = null;
const drop = () => {
  if (button && !button.disposed) {
    button.parent?.removeChild(button);
    button.dispose();
  }
  button = null;
};
const build = () => {
  const { node, variable } = ext.ui.xml;
  const caption = node("text", { x: 0, y: 5, width: 74, height: 18, params: 16, style: 0, name: "dictate_text", caption: "Dictate" }, "",
    variable("auto_size", "center", "String") + variable("text_color", "0x222222", "hex") + variable("bold", "true", "Boolean"));
  button = ext.ui.build(node("border", { x: 0, y: 0, width: 78, height: 28, params: 1, style: 8, name: "dictate_button", color: "0x0e5e5e5" },
    node("region", { x: 2, y: 0, width: 74, height: 28, params: 17, style: 3, name: "dictate", treshold: 0 }, caption)));
  button.findChildByName("dictate").addEventListener(oc.class("WindowMouseEvent").CLICK, ext.guard(toggle, "dictating"));
};
function draw() {
  const field = recognition() && chatField();
  let box = field;
  while (box && box.name !== "bubblecont") box = box.parent;
  if (!box?.parent?.visible) {
    if (listening && !ext.game.room) stop();
    return drop();
  }
  if (!button || button.disposed) {
    build();
    box.parent.addChild(button);
  }
  const line = box.findChildByName("chat_input_container");
  const left = box.x + line.x - button.width - 6;
  button.x = left >= 0 ? left : box.x + line.x + line.width - button.width;
  button.y = left >= 0 ? box.y + line.y + Math.round((line.height - button.height) / 2) : box.y + line.y - button.height - 4;
  const text = button.findChildByName("dictate_text");
  const words = listening ? "Listening" : "Dictate";
  if (text.caption !== words) {
    text.caption = words;
    text.textColor = listening ? 0xc0392b : 0x222222;
  }
}

ext.wrap("RoomChatInputView", "sendChatFromInputField", function (next, ...args) {
  if (listening) stop();
  return next(...args);
});
ext.game.on("roomLeave", stop);
ext.own(() => {
  listening?.abort();
  listening = null;
  drop();
});

// A browser without speech to text shows nothing of this.
if (recognition()) {
  // The command itself is taken out of the input first.
  ext.ui.command(":dictate", () => ext.setTimeout(toggle, 100));
  ext.ui.menu("Dictate", toggle);
  ext.setInterval(draw, 250);
}

ext.parts = { ...ext.parts, joined, toggle, listening: () => listening, button: () => button };
