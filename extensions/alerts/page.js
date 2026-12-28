const ext = oc.extension();
const { xml, View, cut, EVENTS, SOUNDS, settings, permission, note, play, fileOf, keepFile, dropFile } = ext.parts;
const { INK, CARD, heading, menu, checkbox, table, field, action, about } = xml;

const state = ext.state({ event: "name", word: "", picked: "" });
const VOLUMES = [[0.25, "25%"], [0.5, "50%"], [0.7, "70%"], [1, "100%"]];

const change = (key, value) => (settings[key] = { ...settings[key], [state.event]: value });
const sound = (event) => settings.sounds[event] ?? "";
const soundName = (event) => (sound(event) === "own" ? fileOf(event)?.name : SOUNDS.find(([id]) => id === sound(event))?.[1]) ?? "No sound";
const choices = () => [["", "No sound"], ...SOUNDS, ...(fileOf(state.event) ? [["own", "Own file"]] : [])];
const soundRef = { get: () => sound(state.event), set: (value) => change("sounds", value) };
const volumeRef = { get: () => settings.volume, set: (value) => (settings.volume = value) };

const noted = (event) => Boolean(settings.notes[event]) && permission() === "granted";
const noteRef = {
  get: () => noted(state.event),
  set: async (on) => {
    change("notes", on);
    if (on && permission() === "default") {
      await Notification.requestPermission();
      view.render();
    }
  },
};
const noteStatus = () => {
  if (permission() === "denied") return ["Notes are blocked by the browser", INK.amber];
  if (permission() === "missing") return ["This browser has no notes", INK.amber];
  if (noted(state.event)) return ["Desktop note on", INK.green];
  return settings.notes[state.event] ? ["Tick the box to allow notes", INK.amber] : ["No desktop note", INK.grey];
};

function test() {
  const { event } = state;
  play(event, sound(event), settings.volume);
  if (noted(event)) note("Alerts", EVENTS[event]);
}
function pickFile() {
  const { event } = state;
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "audio/*" });
  input.onchange = ext.guard(async () => {
    const [file] = input.files;
    if (!file) return;
    const problem = await keepFile(event, file);
    if (problem) return ext.ui.toast(problem, { title: "Alerts" });
    settings.sounds = { ...settings.sounds, [event]: "own" };
    view.render();
  }, "reading a sound");
  input.click();
}
function removeFile() {
  dropFile(state.event);
  if (sound(state.event) === "own") change("sounds", "");
  view.render();
}

const words = () => [ext.game.me?.name, ...settings.words].filter(Boolean);
function addWord() {
  const word = state.word.trim();
  if (word && !words().some((each) => each.toLowerCase() === word.toLowerCase())) settings.words = [...settings.words, word];
  state.word = "";
  view.setText("word", "");
  view.show("word_hint", true);
}
const removeWord = () => {
  settings.words = settings.words.filter((word) => word !== state.picked);
  state.picked = "";
};

const page = {
  xml: (w, h) => {
    const narrow = w < 700;
    const list = narrow ? 184 : 248;
    const [sounds, volume] = narrow ? [140, 80] : [180, 100];
    const left = w - list - 8;
    const top = CARD + 62;
    const box = sounds + volume + 20;
    return about(0, 0, w, "event", "avatar") +
      heading(2, CARD + 8, "Sound") + menu(0, CARD + 28, sounds, "sound") +
      heading(sounds + 10, CARD + 8, "Volume") + menu(sounds + 8, CARD + 28, volume, "volume") +
      checkbox(box, CARD + 29, left - box, "note", "Desktop note") +
      table(0, top, left, h - top, "events") +
      heading(left + 10, CARD + 8, "Your words") + field(left + 8, CARD + 27, list - 78, "word", "A word") + action(w - 70, CARD + 26, 70, "add", "Add", "", 26) +
      table(left + 8, top, list, h - top - 34, "words") +
      action(w - 100, h - 28, 100, "remove", "Remove", "", 26);
  },
  setUp(view) {
    view.menu("sound", choices, soundRef);
    view.menu("volume", VOLUMES, volumeRef);
    view.box("note", noteRef);
    view.typed("word", (word) => (state.word = word));
    view.onClick("add", addWord);
    view.onClick("remove", removeWord);
    view.table("events", [["Event", ([, name]) => name, 0.45], ["Sound", ([id]) => cut(soundName(id), 120), 0.35], ["Note", ([id]) => (noted(id) ? "yes" : ""), 0.2]], ([id]) => id, ([id]) => (state.event = id));
    view.table("words", [["Word", (word) => cut(word, 200), 1]], (word) => word, (word) => (state.picked = word));
  },
  draw(view) {
    const { event, picked } = state;
    const file = fileOf(event);
    const [status, tone] = noteStatus();
    view.card("event", {
      figure: ext.game.me?.figure,
      title: EVENTS[event],
      from: soundName(event),
      status,
      tone,
      counts: file ? `Own file of ${Math.ceil(file.size / 1024)} KB` : "No file of your own",
      buttons: [["Test", test], ["Own file", pickFile], file && ["Remove file", removeFile]],
    });
    const rows = Object.entries(EVENTS);
    view.tables.events.show(rows, rows.find(([id]) => id === event));
    view.tables.words.show(words(), words().includes(picked) ? picked : null);
  },
};

const isOn = (event) => Boolean(sound(event)) || noted(event);
const summary = () => {
  const on = Object.keys(EVENTS).filter(isOn).length;
  return on ? `${on} of ${Object.keys(EVENTS).length} on` : "All quiet";
};
const view = new View({
  id: "alerts",
  title: "Alerts",
  command: ":alerts",
  pages: { alerts: page },
  head: () => ["Alerts", summary()],
  watch: [settings, state],
});
