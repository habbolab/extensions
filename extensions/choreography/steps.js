const ext = oc.extension();

// What a step can do, all of it something a player does by hand. A show is { id, name, key, repeat, steps: [{ type, value, wait }] }.
const MOST_STEPS = 40;
const MOST_TEXT = 100;
const WAITS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 60];
const KEYS = [["", "No key"], ["F2", "F2"], ["F4", "F4"], ["F7", "F7"], ["F8", "F8"], ["F9", "F9"], ["Insert", "Insert"]];
const SIGNS = [...Array.from({ length: 11 }, (_, at) => [at, `Sign ${at}`]), [11, "Sign heart"], [12, "Sign skull"], [13, "Sign exclamation"], [14, "Sign football"], [15, "Sign smiley"], [16, "Red card"], [17, "Yellow card"]];
const TURNS = ["back right", "right", "front right", "front", "front left", "left", "back left", "back"].map((name, at) => [at, `Turn ${name}`]);
const TYPES = [["dance", "Dance"], ["act", "Action"], ["posture", "Sit or stand"], ["turn", "Turn"], ["sign", "Sign"], ["effect", "Effect"], ["say", "Say"], ["pause", "Pause"]];
const DANCES = [[1, "Dance"], [2, "Pogo mogo"], [3, "Duck funk"], [4, "The rollie"], [0, "Stop dancing"]];
const ACTS = [[1, "Wave"], [2, "Blow a kiss"], [3, "Laugh"], [5, "Idle"]];
const POSTURES = [[1, "Sit down"], [0, "Stand up"]];

const player = () => ext.game.engine?.sessionDataManager;
// The game offers some of these to members of Habbo Club only.
const allowed = ({ type, value }) => (type === "dance" ? value < 2 || Boolean(player()?.hasClub) : type === "act" ? ![2, 3].includes(value) || Boolean(player()?.hasVip) : true);

// The client keeps your inventory with the view of the room.
let desktop = null;
ext.wrap("RoomDesktop", "updateColor", function (next) {
  desktop = this;
  next();
});
const inventory = () => desktop?.inventory ?? null;
const effectName = (id) => ext.ui.windowManager?.localization?.getLocalization(`fx_${id}`, "") || `Effect ${id}`;
// Effects that already run. Choosing one of another kind would start its clock, so those are left alone.
const effects = () => (inventory()?.getActivatedAvatarEffects() ?? []).map((effect) => [effect.type, effectName(effect.type)]);

function choicesOf(type) {
  if (type === "effect") return [[0, "No effect"], ...effects()];
  const list = { dance: DANCES, act: ACTS, posture: POSTURES, turn: TURNS, sign: SIGNS }[type] ?? [];
  return list.filter(([value]) => allowed({ type, value }));
}

function labelOf({ type, value }) {
  if (type === "say") return `Say "${value}"`;
  if (type === "pause") return "Pause";
  if (type === "effect") return value ? `Effect: ${effectName(value)}` : "No effect";
  const list = { dance: DANCES, act: ACTS, posture: POSTURES, turn: TURNS, sign: SIGNS }[type];
  return list?.find(([each]) => each === value)?.[1] ?? "Unknown step";
}

// A step from what was picked, or null. A line that starts like a command of the client or the hotel is refused.
function stepOf(type, value, wait) {
  if (!TYPES.some(([id]) => id === type)) return null;
  const step = { type, wait: WAITS.includes(wait) ? wait : 2 };
  if (type === "say") {
    const text = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MOST_TEXT);
    return text && !/^[:_]/.test(text) ? { ...step, value: text, wait: Math.max(step.wait, 4) } : null;
  }
  if (type === "pause") return { ...step, value: 0 };
  return choicesOf(type).some(([each]) => each === value) ? { ...step, value } : null;
}
const lengthOf = (steps) => steps.reduce((total, step) => total + step.wait, 0);

ext.parts = { ...ext.parts, MOST_STEPS, MOST_TEXT, WAITS, KEYS, TYPES, allowed, inventory, choicesOf, labelOf, stepOf, lengthOf };
