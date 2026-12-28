const ext = oc.extension();
const { options, engine, WAYS, steps } = ext.parts;

const { up, right, down, left } = WAYS;
const ARROWS = { ArrowUp: up, ArrowRight: right, ArrowDown: down, ArrowLeft: left };
const LETTERS = { KeyW: up, KeyD: right, KeyS: down, KeyA: left };
const held = new Map();
const walking = steps(() => [...held.values()]);

const wayOf = (code) => (options.arrows && ARROWS[code]) || (options.letters && LETTERS[code]) || null;
// The chat field keeps the focus all the time you are in a room, so it only counts once something is in it.
const isChatEmpty = () => [0, 1, 2, 3].some((layer) => {
  const field = ext.ui.windowManager.getDesktop(layer)?.findChildByName("chat_input");
  return field?.focused && !field.text;
});
// A key typed in an HTML window comes from inside a shadow root, where only the path of the event tells the field.
const isWriting = (event) => {
  const target = event.composedPath?.()[0] ?? document.activeElement;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? "") || target?.isContentEditable) return true;
  return ext.ui.desktop()?.getDisplayObject()?.stage?.focus instanceof oc.class("TextField") && !isChatEmpty();
};
const letGo = () => {
  held.clear();
  walking.stop();
};
const forget = () => {
  held.clear();
  walking.forget();
};

ext.listen(window, "keydown", (event) => {
  const way = wayOf(event.code);
  if (!way || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !ext.game.session || engine().getActiveRoomIsPlayingGame() || isWriting(event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (held.has(event.code)) return;
  held.set(event.code, way);
  walking.start();
}, { capture: true });
ext.listen(window, "keyup", ({ code }) => {
  if (held.delete(code) && !held.size) letGo();
}, { capture: true });
ext.listen(window, "blur", letGo);
ext.listen(window, "mousedown", forget, { capture: true });
ext.game.on("roomLeave", forget);
options.watch(letGo);
