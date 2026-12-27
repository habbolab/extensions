const ext = oc.extension();
const { work, run, each, tick, problem, sleep, gate, room, watchRoom, whole, stay, rights, roomName, titleOf, setAltitude } = ext.parts;

const KINDS = {
  trigger: ["Trigger", "Triggers"],
  selector: ["Selector", "Selectors"],
  condition: ["Condition", "Conditions"],
  addon: ["Add-on", "Add-ons"],
  effect: ["Effect", "Effects"],
  variable: ["Variable", "Variables"],
};
const CODES = { trg: "trigger", slc: "selector", cnd: "condition", xtra: "addon", act: "effect", var: "variable" };
const kindOf = (name) => CODES[/^(?:wf_|test_)(?:proto_|ltdproto_|test_)?(trg|cnd|act|slc|xtra|var)(?:_|$)/.exec(name ?? "")?.[1]] ?? null;

// An add-on goes with the kind it does something to, and keeps its place among those.
const BELONGS = [[/^wf_xtra_(var|varfx)_/, "variable"], [/^wf_xtra_(filter|scan)_/, "selector"], [/^wf_xtra_(or_eval|execution_limit)$/, "addon"]];
const groupOf = ({ name, kind }) => (kind === "addon" ? (BELONGS.find(([names]) => names.test(name))?.[1] ?? "effect") : kind);

const cents = (z) => Math.round(z * 100);
const options = ext.state({ order: Object.keys(KINDS), auto: false }, { persist: true });
const changes = ext.state({ stacks: 0 });
const JUST = 2000;
const SETTLED = 800;
const PLACED = 5000;
const STUCK = "A box did not move";

// Heights as numbers in hundredths, from the bottom up. At one height, the kinds go in their order.
function stackUp(items, order = options.order) {
  const stacks = new Map();
  for (const { id, name, x, y, z } of items) {
    const kind = kindOf(name);
    if (!kind) continue;
    const key = `${x},${y}`;
    if (!stacks.has(key)) stacks.set(key, { key, x, y, boxes: [] });
    const box = { id, name, kind, z: cents(z) };
    stacks.get(key).boxes.push(Object.assign(box, { at: order.indexOf(groupOf(box)) }));
  }
  for (const { boxes } of stacks.values()) boxes.sort((a, b) => a.z - b.z || a.at - b.at || a.id - b.id);
  return [...stacks.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}
const sorted = (boxes) => [...boxes].sort((a, b) => a.at - b.at || boxes.indexOf(a) - boxes.indexOf(b));

// Gives the heights of a stack to its boxes in another order. What goes up goes first, from the top, and what goes down after
// that, from the bottom: boxes that keep their order do so at every step, also when it is stopped halfway.
function stepsTo(boxes, wanted) {
  if (wanted.every((box, at) => box === boxes[at])) return [];
  const heights = [];
  for (const { z } of boxes) heights.push(Math.max(z, (heights.at(-1) ?? -1) + 1));
  const steps = wanted.map(({ id, z }, at) => ({ id, from: z, to: heights[at] })).filter(({ from, to }) => from !== to);
  return [...steps.filter(({ from, to }) => to > from).reverse(), ...steps.filter(({ from, to }) => to < from)];
}
// Which of two boxes at one height goes first is not known here, so their stack is left alone.
const unclear = (boxes) => boxes.some((box, at) => boxes.slice(at + 1).some((other) => other.z === box.z && other.at === box.at));
const planOf = ({ boxes }) => {
  const steps = stepsTo(boxes, sorted(boxes));
  return steps.length && unclear(boxes) ? { steps: [], why: "Boxes at one height" } : { steps, why: "" };
};

let known = null;
const isKnown = () => room.complete && room.id === ext.game.room?.id;
const itemsNow = () => (isKnown() ? [...room.floor.values()] : (ext.game.room?.furni ?? []).map(({ id, className: name, x, y, z }) => ({ id, name, x, y, z })));
function stacks() {
  known ??= stackUp(itemsNow()).map((stack) => ({ ...stack, ...planOf(stack) }));
  return known;
}
const stackAt = (key) => stacks().find((stack) => stack.key === key) ?? null;
let telling = null;
const changed = () => {
  known = null;
  telling ??= ext.setTimeout(() => {
    telling = null;
    changes.stacks++;
  }, 200);
};
watchRoom((type, item) => (type === "wall" || (item && !kindOf(item.name)) ? null : changed()));
ext.game.watch(() => isKnown() || changed());
options.watch(changed);

const canChange = () => Boolean(ext.game.engine?.roomEvents?.wiredMenu?.hasWritePermission) || rights();

// Moves the boxes of one stack, and stops when somebody else changes it.
async function lay(key, steps, moved) {
  const [x, y] = key.split(",").map(Number);
  const heights = new Map(stackUp(itemsNow()).find((stack) => stack.key === key)?.boxes.map(({ id, z }) => [id, z]));
  for (const { id, to } of steps) {
    await gate();
    for (const [each, z] of heights) {
      const item = room.floor.get(each);
      if (!item || item.x !== x || item.y !== y || cents(item.z) !== z) return "Somebody changed it";
    }
    if (!(await setAltitude(id, to / 100))) return STUCK;
    const until = Date.now() + JUST;
    while (room.floor.has(id) && cents(room.floor.get(id).z) !== to && Date.now() < until) await sleep(40);
    // The hotel said it is there, so a message about it was missed.
    if (room.floor.has(id)) room.floor.get(id).z = to / 100;
    heights.set(id, to);
    moved();
  }
  return "";
}
async function layAll(title, jobs) {
  let done = 0;
  await run(title, ["Heights"], async (step) => {
    stay();
    await step("Heights", jobs.reduce((sum, { steps }) => sum + steps.length, 0));
    await each(jobs, 4, async ({ key, plan }) => {
      const stack = stackUp(itemsNow()).find((each) => each.key === key);
      const steps = stack ? plan(stack) : [];
      const why = await lay(key, steps, () => (done++, tick()));
      if (why === STUCK && !done) throw new Error("The hotel does not let you change heights here");
      if (why) problem(key, why, key);
    });
  });
  changed();
}

const many = (number, one, more = `${one}s`) => `${number.toLocaleString("en")} ${number === 1 ? one : more}`;
const boxes = (number) => many(number, "box", "boxes");
async function here() {
  await whole();
  if (!canChange()) throw new Error("You have no rights to change wired here");
  known = null;
  const { id } = room;
  return () => {
    if (room.id !== id || room.leaving || ext.game.room?.id !== id) throw new Error("You went to another room");
  };
}
const jobOf = ({ key, steps }) => ({ key, steps, plan: (stack) => planOf(stack).steps });

async function sortStack(key) {
  await here();
  const stack = stackAt(key);
  if (stack?.why) throw new Error(stack.why);
  if (stack?.steps.length) await layAll("Sorting", [jobOf(stack)]);
}
async function sortAll() {
  const still = await here();
  const jobs = stacks().filter(({ steps }) => steps.length).map(jobOf);
  if (!jobs.length) return;
  const moves = jobs.reduce((sum, { steps }) => sum + steps.length, 0);
  if (!(await ext.ui.confirm(`Move ${boxes(moves)} in ${many(jobs.length, "stack")} in ${roomName()}?`, { yes: "Sort" }))) return;
  still();
  await layAll("Sorting", jobs);
}
async function moveBox(key, id, by) {
  await here();
  const plan = (stack) => {
    const at = stack.boxes.findIndex((box) => box.id === id);
    const wanted = [...stack.boxes];
    if (at < 0 || !wanted[at + by]) return [];
    [wanted[at], wanted[at + by]] = [wanted[at + by], wanted[at]];
    return stepsTo(stack.boxes, wanted);
  };
  const stack = stackAt(key);
  const steps = stack ? plan(stack) : [];
  if (steps.length) await layAll("Moving", [{ key, steps, plan }]);
}

// Where you put something yourself, and until when a box that comes there is taken to be yours.
const placing = new Map();
const placed = (x, y) => options.auto && placing.set(`${x},${y}`, Date.now() + PLACED);
ext.packets.intercept("out", "PlaceObject", ({ args: [text] }) => {
  const [, x, y] = String(text).split(" ").map(Number);
  placed(x, y);
});
ext.packets.intercept("out", "BuildersClubPlaceRoomItem", ({ args: [, , , x, y] }) => placed(x, y));
const waiting = new Set();
let sorting = null;
const sortSoon = () => {
  sorting?.();
  sorting = ext.setTimeout(async () => {
    if (!waiting.size) return;
    if (work.busy) return sortSoon();
    const keys = [...waiting];
    waiting.clear();
    const jobs = stacks().filter(({ key, steps }) => keys.includes(key) && steps.length).map(jobOf);
    if (jobs.length && isKnown() && canChange()) await layAll("Sorting", jobs);
  }, SETTLED);
};
watchRoom((type, item) => {
  if (type === "room" && !room.complete) {
    placing.clear();
    waiting.clear();
  }
  if (type !== "add" || !options.auto || !kindOf(item.name)) return;
  const key = `${item.x},${item.y}`;
  if (!(placing.get(key) > Date.now())) return;
  waiting.add(key);
  sortSoon();
});

const shortName = (name) => titleOf(name).replace(/^(?:ancient )?(?:wired|variable)\b[^:]*:\s*/i, "");
const summary = ({ boxes }, kinds = Object.keys(KINDS)) =>
  kinds.map((kind) => [kind, boxes.filter((box) => box.kind === kind).length]).filter(([, amount]) => amount).map(([kind, amount]) => `${amount} ${KINDS[kind][amount === 1 ? 0 : 1].toLowerCase()}`).join(", ");

Object.assign(ext.parts, { KINDS, options, changes, groupOf, stackUp, stepsTo, planOf, stacks, stackAt, canChange, sortStack, sortAll, moveBox, many, boxes, shortName, summary });
