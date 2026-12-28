const ext = oc.extension();
const { xml, INK, View, room, roomName, rights, whole, leave, work, history, clear, kindOf, titleOf, undo, redo } = ext.parts;
const { table, about, CARD } = xml;

const plural = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;
const inRoom = () => Boolean(ext.game.room);
const ready = () => inRoom() && room.complete && room.id === ext.game.room.id;
const placeOf = ({ wall, before, after }) => {
  const spot = after ?? before;
  if (wall) return `Wall ${/w=(-?\d+,-?\d+)/.exec(spot.at)?.[1] ?? ""}`;
  return `${spot.x}, ${spot.y}${spot.z ? ` at ${spot.z}` : ""}`;
};
const furniOf = ({ name, wall, before, after }) => {
  const poster = name === "poster" && ext.ui.windowManager?.localization?.getLocalization?.(`poster_${(after ?? before).state}_name`);
  return poster || titleOf(name, wall);
};

const reading = ext.state({ on: false });
async function read() {
  if (reading.on || work.busy) return;
  reading.on = true;
  try {
    leave();
    await whole();
  } catch (error) {
    ext.ui.toast(error.message);
  } finally {
    reading.on = false;
  }
}

const status = () => {
  if (!inRoom()) return ["Not in a room", INK.grey];
  if (reading.on) return ["Reading the room", INK.grey];
  if (!ready()) return ["Room not read yet", INK.amber];
  if (!rights()) return ["No rights here", INK.grey];
  return work.busy ? [work.title, INK.amber] : ["Recording", INK.green];
};
// The newest step on top, the undone ones above what is still done.
const rows = () => [...history.undone.map((step) => ({ ...step, undone: true })), ...history.done.toReversed()];

const page = {
  xml: (w, h) => about(0, 0, w, "room", "none") + table(0, CARD + 8, w, h - CARD - 8, "steps"),
  setUp(view) {
    view.table("steps", [["Step", kindOf, 0.16], ["Furni", furniOf, 0.46], ["Where", placeOf, 0.26], ["", ({ undone }) => (undone ? "Undone" : ""), 0.12]], ({ key }) => key);
  },
  draw(view) {
    const [words, tone] = status();
    const { done, undone } = history;
    const can = ready() && rights() && !work.busy;
    const next = done.at(-1);
    view.card("room", {
      title: inRoom() ? roomName() : "No room",
      from: inRoom() && !ready() ? "" : done.length + undone.length ? plural(done.length + undone.length, "step") : "No steps yet",
      status: words,
      tone,
      counts: ready() && next ? `Undo: ${kindOf(next).toLowerCase()} ${furniOf(next)}` : "",
      line: !ready() ? "" : work.failed ? work.note : (work.problems[0]?.why ?? ""),
      buttons:
        inRoom() && !ready()
          ? [["Read room", read]]
          : [can && done.length && ["Undo", undo], can && undone.length && ["Redo", redo], !work.busy && done.length + undone.length && ["Forget", clear]].filter(Boolean),
    });
    view.tables.steps.show(ready() ? rows() : []);
  },
};

const view = new View({
  id: "build-undo", title: "Undo", command: ":undo",
  pages: { room: page },
  head: () => ["Undo", ready() && history.done.length ? `${plural(history.done.length, "step")} to undo` : "Nothing to undo"],
  watch: [history, work, reading],
});
ext.game.watch(() => view.render());

// The chat field keeps the focus all the time you are in a room, so it only counts once something is in it.
const chatWaits = () => [0, 1, 2, 3].some((layer) => {
  const field = ext.ui.windowManager.getDesktop(layer)?.findChildByName("chat_input");
  return field?.focused && !field.text;
});
const isTyping = () => {
  const { activeElement } = document;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(activeElement?.tagName ?? "") || activeElement?.isContentEditable) return true;
  return ext.ui.desktop()?.getDisplayObject()?.stage?.focus instanceof oc.class("TextField") && !chatWaits();
};
// Ctrl or Cmd with Z undoes, with Shift or with Y it redoes.
ext.listen(window, "keydown", (event) => {
  const letter = event.key.toLowerCase();
  if (!(event.ctrlKey || event.metaKey) || event.altKey || (letter !== "z" && letter !== "y")) return;
  const back = letter === "z" && !event.shiftKey;
  if (!ready() || !rights() || !history[back ? "done" : "undone"].length || isTyping()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) (back ? undo : redo)();
}, { capture: true });

ext.parts = { ...ext.parts, view, read };
