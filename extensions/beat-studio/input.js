const ext = oc.extension();

// The pads in a row on the keyboard, by where the keys are.
const PAD_KEYS = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL"];
// Most pad controllers start at C1.
const FIRST_NOTE = 36;
const padOfNote = (note) => ((((note - FIRST_NOTE) % 9) + 9) % 9) + 1;

// Somebody who is writing keeps their keys: a field of the page, or one of the game with text in it.
const writing = (event) => {
  // A field of an HTML window is inside a shadow root, where only the path of the event tells it.
  const target = event.composedPath?.()[0] ?? document.activeElement;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? "") || target?.isContentEditable) return true;
  const focus = ext.ui.desktop()?.getDisplayObject()?.stage?.focus;
  return focus instanceof oc.class("TextField") && Boolean(focus.text);
};

function listenKeys({ on, pad, play }) {
  ext.listen(window, "keydown", (event) => {
    const key = PAD_KEYS.indexOf(event.code);
    if ((key < 0 && event.code !== "Space") || event.ctrlKey || event.metaKey || event.altKey || !on() || writing(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (key < 0) play();
    else pad(key + 1, 1);
  }, { capture: true });
}

// MIDI notes play the pads. `state` is told what there is to say about the devices.
function midiPads({ pad, state }) {
  let access = null;
  let wanted = false;
  const heard = ext.guard(({ data: [status, note, velocity] }) => (status & 0xf0) === 0x90 && velocity && pad(padOfNote(note), velocity / 127), "a MIDI note");
  const attach = () => {
    const inputs = [...access.inputs.values()];
    for (const input of inputs) input.onmidimessage = wanted ? heard : null;
    state(!wanted ? "" : inputs.length ? `MIDI: ${inputs.map((input) => input.name).join(", ")}` : "No MIDI device");
  };
  const set = async (on) => {
    wanted = on;
    if (!access && on) {
      try {
        access = await navigator.requestMIDIAccess();
      } catch {
        return state("MIDI is not allowed here");
      }
      access.onstatechange = attach;
    }
    if (access) attach();
    else state("");
  };
  ext.own(() => set(false));
  return set;
}

ext.parts = { ...ext.parts, PAD_KEYS, padOfNote, listenKeys, midiPads };
