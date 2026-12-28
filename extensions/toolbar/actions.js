const ext = oc.extension();
const { clientWindows, extensionWindows, runCommand, comboOf, typing } = ext.parts;

const KINDS = [["open", "Open"], ["say", "Say"], ["command", "Command"]];
const SAY_AGAIN = 1500;
const MOST = 30;

const state = ext.state({ buttons: [], shown: true }, { persist: true });
// What the windows of extensions are now, read again when it matters.
const windows = ext.state({ list: clientWindows() });

const readWindows = async () => (windows.list = [...extensionWindows(await oc.extensions.list()).sort((a, b) => a.name.localeCompare(b.name)), ...clientWindows()]);

let said = 0;
async function press(button) {
  if (!button) return;
  const text = String(button.text ?? "").trim();
  if (button.kind === "open") {
    await readWindows();
    const window = windows.list.find((each) => each.id === button.target);
    if (window) window.open();
    else ext.ui.toast(`${button.name} has no window to open`);
  } else if (!text) return;
  // A line that is a command is never said out loud.
  else if (button.kind === "command" || /^[:;]/.test(text)) {
    if (!runCommand(text)) ext.ui.toast(`${text.split(" ")[0]} is not available`);
  } else if (ext.game.room && Date.now() - said >= SAY_AGAIN) {
    said = Date.now();
    ext.game.say(text);
  }
}

const hold = ext.state({ recording: false });
let take = null;
// The next hotkey goes to `done`; Escape keeps what there was.
const record = (done) => {
  take = done;
  hold.recording = true;
};
const stopRecording = () => {
  take = null;
  hold.recording = false;
};

ext.listen(window, "keydown", (event) => {
  const combo = comboOf(event);
  let run = null;
  if (take && event.key === "Escape") run = stopRecording;
  else if (take && combo) {
    const done = take;
    run = () => (stopRecording(), done(combo));
  } else if (!take && combo && !typing()) {
    const button = state.buttons.find((each) => each.key === combo);
    if (button) run = () => event.repeat || ext.guard(press, `the ${button.name} hotkey`)(button);
  }
  if (!run) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  run();
}, true);

const add = () => {
  if (state.buttons.length >= MOST) return null;
  const id = state.buttons.reduce((top, each) => Math.max(top, each.id), 0) + 1;
  state.buttons = [...state.buttons, { id, name: `Button ${id}`, kind: "open", target: "", text: "", key: "" }];
  return id;
};
// A hotkey belongs to one button.
const change = (id, changes) =>
  (state.buttons = state.buttons.map((each) => {
    if (each.id === id) return { ...each, ...changes };
    return changes.key && each.key === changes.key ? { ...each, key: "" } : each;
  }));
const remove = (id) => (state.buttons = state.buttons.filter((each) => each.id !== id));
const shift = (id, by) => {
  const list = [...state.buttons];
  const at = list.findIndex((each) => each.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.length) return;
  [list[at], list[to]] = [list[to], list[at]];
  state.buttons = list;
};

ext.parts = { ...ext.parts, KINDS, state, windows, hold, readWindows, press, record, stopRecording, add, change, remove, shift };
