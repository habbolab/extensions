const ext = oc.extension();
const { ACTIONS, WAYS, steps } = ext.parts;

// In the order of the standard mapping of the browser.
const BUTTONS = ["A", "B", "X", "Y", "Left bumper", "Right bumper", "Left trigger", "Right trigger", "Select", "Start", "Left stick press", "Right stick press", "D-pad up", "D-pad down", "D-pad left", "D-pad right", "Home"];
const DPAD = { 12: "up", 13: "down", 14: "left", 15: "right" };
const DEFAULTS = { 0: "sit", 1: "wave", 2: "dance", 3: "inventory", 4: "turnLeft", 5: "turnRight", 6: "zoomOut", 7: "zoomIn", 9: "catalog" };
const DEAD = 0.5;
// How far to a side the stick points before it counts for that side too: 8 directions.
const SIDE = Math.sin(Math.PI / 8);

const settings = ext.state({ stick: true, dpad: true, buttons: DEFAULTS }, { persist: true });
const status = ext.state({ name: "" });
const listeners = [];

const isWalking = (button) => settings.dpad && button in DPAD;
const stickWays = (x = 0, y = 0) => {
  const far = Math.hypot(x, y);
  if (far < DEAD) return [];
  const [right, down] = [x / far, y / far];
  return [right > SIDE && "right", right < -SIDE && "left", down > SIDE && "down", down < -SIDE && "up"].filter(Boolean);
};
const waysOf = (pad) => [
  ...(settings.stick ? stickWays(...pad.axes) : []),
  ...(settings.dpad ? Object.entries(DPAD).filter(([at]) => pad.buttons[at]?.pressed).map(([, way]) => way) : []),
];

let held = [];
const down = new Set();
const walking = steps(() => held.map((way) => WAYS[way]));
let frame = 0;

const pads = () => [...(navigator.getGamepads?.() ?? [])].filter((pad) => pad?.connected);
const hasFocus = () => !document.hidden && document.hasFocus();
function walk(ways) {
  if (ways.join() === held.join()) return;
  held = ways;
  if (held.length) walking.start();
  else walking.stop();
}
function press(button) {
  // While the window is open, a press only picks the button in it.
  if (listeners.some((picks) => picks(button))) return;
  if (!isWalking(button)) ACTIONS[settings.buttons[button] ?? ""]?.[1]();
}
function read(pad, act = true) {
  pad.buttons.forEach((button, at) => {
    const key = `${pad.index} ${at}`;
    if (!button.pressed) return void down.delete(key);
    if (down.has(key)) return;
    down.add(key);
    if (act) press(at);
  });
}
const tick = ext.guard(poll, "reading the controller");
function poll() {
  const found = pads();
  frame = found.length ? requestAnimationFrame(tick) : 0;
  for (const pad of found) read(pad);
  walk([...new Set(found.flatMap(waysOf))]);
}
function rest() {
  cancelAnimationFrame(frame);
  frame = 0;
  down.clear();
  walk([]);
}
// Reads only while a controller is there and the game has the focus.
function wake() {
  const found = pads();
  status.name = found[0]?.id.replace(/\s*\(.*\)\s*$/, "") || (found.length ? "Controller" : "");
  rest();
  if (!found.length || !hasFocus()) return;
  // What is down already was pressed somewhere else.
  for (const pad of found) read(pad, false);
  frame = requestAnimationFrame(tick);
}

ext.listen(window, "gamepadconnected", wake);
ext.listen(window, "gamepaddisconnected", wake);
ext.listen(window, "focus", wake);
ext.listen(window, "blur", rest);
ext.listen(document, "visibilitychange", wake);
ext.game.on("roomLeave", () => (held = []));
ext.own(rest);
wake();

ext.parts = { ...ext.parts, BUTTONS, DEFAULTS, settings, status, isWalking, stickWays, onPress: (picks) => listeners.push(picks) };
