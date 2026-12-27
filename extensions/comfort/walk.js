const ext = oc.extension();
const { options, engine } = ext.parts;

// As you see the room: up is to the back corner.
const UP = [-1, -1], RIGHT = [1, -1], DOWN = [1, 1], LEFT = [-1, 1];
const ARROWS = { ArrowUp: UP, ArrowRight: RIGHT, ArrowDown: DOWN, ArrowLeft: LEFT };
const LETTERS = { KeyW: UP, KeyD: RIGHT, KeyS: DOWN, KeyA: LEFT };
const AHEAD = 2;
const held = new Map();
let asked = "";

const wayOf = (code) => (options.arrows && ARROWS[code]) || (options.letters && LETTERS[code]) || null;
// The chat field keeps the focus all the time you are in a room, so it only counts once something is in it.
const isChatEmpty = () => [0, 1, 2, 3].some((layer) => {
  const field = ext.ui.windowManager.getDesktop(layer)?.findChildByName("chat_input");
  return field?.focused && !field.text;
});
const isWriting = () => {
  const { activeElement } = document;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(activeElement?.tagName ?? "") || activeElement?.isContentEditable) return true;
  return ext.ui.desktop()?.getDisplayObject()?.stage?.focus instanceof oc.class("TextField") && !isChatEmpty();
};
const towards = (ways, flipped = false) => {
  const [x, y] = [0, 1].map((at) => Math.sign(ways.reduce((sum, way) => sum + way[at], 0)));
  return flipped ? [y, x] : [x, y];
};
const isTile = (x, y) => {
  const map = engine().getFurniStackingHeightMap(engine().activeRoomId);
  return !map || map.validateLocation(x, y, 1, 1, -1, -1, 0, 0, true);
};
const go = ([x, y]) => {
  const wanted = `${x},${y}`;
  if (wanted === asked) return;
  asked = wanted;
  ext.game.walk(x, y);
};
const ahead = ({ x, y }) => {
  const [dx, dy] = towards([...held.values()], engine().getRoomCanvasIsFlipped(engine().activeRoomId));
  const tiles = [];
  for (let at = 1; at <= AHEAD && (dx || dy) && isTile(x + dx * at, y + dy * at); at++) tiles.push([x + dx * at, y + dy * at]);
  return tiles;
};
// It asks two tiles ahead: one tile reaches the hotel too late, and you would stop on every tile.
let next = null;
const step = (from) => {
  const room = ext.game.session;
  if (!held.size || !room || room.isSpectatorMode || engine().isMoveBlocked()) return;
  const tiles = ahead(from);
  next = tiles.length > 1 ? tiles[0] : null;
  if (tiles.length) go(tiles.at(-1));
};
const start = () => {
  const me = ext.game.me;
  asked = "";
  if (me?.x != null) step({ x: Math.round(me.x), y: Math.round(me.y) });
};
const letGo = () => {
  held.clear();
  if (next && ext.game.session) go(next);
  next = null;
};
const forget = () => {
  held.clear();
  next = null;
};

ext.listen(window, "keydown", (event) => {
  const way = wayOf(event.code);
  if (!way || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !ext.game.session || engine().getActiveRoomIsPlayingGame() || isWriting()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (held.has(event.code)) return;
  held.set(event.code, way);
  start();
}, { capture: true });
ext.listen(window, "keyup", ({ code }) => {
  if (held.delete(code) && !held.size) letGo();
}, { capture: true });
ext.listen(window, "blur", letGo);
ext.listen(window, "mousedown", forget, { capture: true });
ext.game.on("roomLeave", forget);
options.watch(letGo);

// Every step the hotel makes you take asks for the next one, as long as the key is down.
ext.packets.intercept("in", "UserUpdate", ({ values }) => {
  if (!held.size) return;
  const mine = ext.game.session?.ownUserRoomId;
  for (let at = 0; at < values.userUpdateCount; at++) {
    const update = values.getUserUpdateData(at);
    if (update?.id === mine && update.isMoving) step({ x: update.targetX, y: update.targetY });
  }
});

Object.assign(ext.parts, { towards });
