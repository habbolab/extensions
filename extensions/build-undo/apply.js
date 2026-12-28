const ext = oc.extension();
const { room, rights, stay, run, gate, send, ask, sleep, work, problem, titleOf, Placer, readInventory, pickUp, setHeight, history, spotOf, sameSpot, kindOf } = ext.parts;

const WALL = 20;
// Ids from here on are Builders Club furni.
const LENT = 2147418112;

async function take({ wall, id }) {
  if (!wall) {
    if ((await pickUp([id])).size) throw new Error("It could not be picked up");
    return;
  }
  await send("pickup", "PickupObject", id, WALL, true);
  for (let wait = 0; wait < 30 && room.wall.has(id); wait++) await sleep(100);
  if (room.wall.has(id)) throw new Error("It could not be picked up");
}

// The furni itself or one like it from your inventory, or else from Builders Club. Nothing is bought.
async function putBack({ wall, id }, to) {
  await readInventory();
  await gate();
  const placer = new Placer();
  try {
    const item = { ...to, id };
    const found = await placer[wall ? "wall" : "floor"](item, id >= LENT ? ["club", "own"] : ["own", "club"]);
    if (!found.id) throw new Error(found.why);
    return found.id;
  } finally {
    placer.close();
  }
}

async function move({ wall, id }, to) {
  if (sameSpot(spotOf(wall, id), to, wall)) return;
  const message = wall ? ["MoveWallItem", [id, WALL, to.at], "ItemUpdate"] : ["MoveObject", [id, to.x, to.y, to.dir], "ObjectUpdate"];
  await ask("move", ...message, { where: ({ values }) => values.data?.id === id, tries: 2 }).catch(() => null);
  await gate();
  if (!spotOf(wall, id) || !sameSpot(spotOf(wall, id), to, wall)) throw new Error("The hotel did not move it");
}

// A furni that was placed again can have another id, which the other steps have to follow.
const renamed = (steps, wall, from, to) => steps.map((step) => (step.wall === wall && step.id === from ? { ...step, id: to } : step));

const asLeft = ({ wall, id, kind }, from) => {
  const now = spotOf(wall, id);
  return from ? Boolean(now) && sameSpot(now, from, wall, kind === "height") : !now;
};

// Brings the furni of a step from how it is now to how it was, or is to be again.
async function change(step, from, to) {
  const { wall, id, kind } = step;
  if (!to) return take(step);
  let made = id;
  if (!from) {
    made = await putBack(step, to);
    if (made !== id) Object.assign(history, { done: renamed(history.done, wall, id, made), undone: renamed(history.undone, wall, id, made) });
  } else if (kind !== "height") await move(step, to);
  if (wall) return;
  if (kind === "height") await setHeight(made, to.z);
  await gate();
  const after = spotOf(false, made);
  if (after && Math.abs(after.z - to.z) >= 0.02) {
    if (kind === "height") throw new Error("The height could not be set");
    problem(titleOf(after.name), "At another height");
  }
}

// back: undo, else redo.
async function travel(back) {
  const [from, onto] = back ? ["done", "undone"] : ["undone", "done"];
  const step = history[from].at(-1);
  if (!step || work.busy) return;
  if (!room.complete || room.id !== history.room) return ext.ui.toast("The room is not read yet.");
  if (!rights()) return ext.ui.toast("You have no rights here.");
  const name = titleOf(step.name, step.wall);
  const [was, will] = back ? [step.after, step.before] : [step.before, step.after];
  if (!asLeft(step, was)) {
    history[from] = history[from].filter(({ key }) => key !== step.key);
    return ext.ui.toast(`${name}: changed since, step dropped`);
  }
  await run(back ? "Undoing" : "Redoing", [kindOf(step)], async () => {
    stay();
    await gate();
    await change(step, was, will);
    const moved = history[from].find(({ key }) => key === step.key);
    if (!moved) return;
    Object.assign(history, { [from]: history[from].filter((each) => each !== moved), [onto]: [...history[onto], moved] });
  });
  if (work.failed) ext.ui.toast(`${name}: ${work.note}`);
  else if (work.problems.length) ext.ui.toast(`${name}: ${work.problems[0].why}`);
}

ext.parts = { ...ext.parts, undo: () => travel(true), redo: () => travel(false) };
