const ext = oc.extension();

const MODIFIERS = ["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Dead"];
// The clipboard and select all stay what they are.
const KEPT = /^(Ctrl|Cmd)\+[ACVXZ]$/;

// The physical key, as Alt and Shift change what a key types.
const nameOf = (event) => /^(?:Key|Digit)(\w)$/.exec(event.code)?.[1] ?? /^(Numpad\d)$/.exec(event.code)?.[1] ?? (event.key === " " ? "Space" : event.key.length === 1 ? event.key.toUpperCase() : event.key);

// "Ctrl+Shift+1", or "" for what is not a hotkey: a plain key is typing.
function comboOf(event) {
  if (MODIFIERS.includes(event.key) || event.getModifierState?.("AltGraph")) return "";
  const held = [event.ctrlKey && "Ctrl", event.metaKey && "Cmd", event.altKey && "Alt", event.shiftKey && "Shift"].filter(Boolean);
  const name = nameOf(event);
  if (!/^F\d\d?$/.test(name) && !(event.ctrlKey || event.metaKey || event.altKey)) return "";
  const combo = [...held, name].join("+");
  return KEPT.test(combo) ? "" : combo;
}

const chatBar = () => {
  for (let layer = 0; layer < 4; layer++) {
    const found = ext.ui.windowManager?.getDesktop(layer)?.findChildByName("chat_input");
    if (found) return found;
  }
  return null;
};

// Whether keys are going into a text: a field of the page, or one of the client. The chat bar with nothing in it is not.
function typing() {
  const element = globalThis.document?.activeElement;
  if (element && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable) && element.getAttribute("aria-label") !== "Game text input") return true;
  const field = ext.ui.desktop()?.getDisplayObject()?.stage?.focus;
  if (!(field instanceof oc.class("TextField")) || !field.canEditSelection()) return false;
  return Boolean(field.text) || !chatBar()?.focused;
}

ext.parts = { ...ext.parts, comboOf, typing };
