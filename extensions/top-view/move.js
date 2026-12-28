const ext = oc.extension();
const { work, run, tick, problem, sleep, each, room, stay, rights, titleOf, tilesOf, tileKey, Placer, STACKING, layCarpet, setHeight, pickUp, moveTo, askTile, askArea, single, asking, agree, here, inArea, inRoom, count, plan, checkPlan, round, TOO_HIGH, Stopped } = ext.parts;

const KEPT = 20;
const where = ({ x, y }) => `${x}, ${y}`;
const asItIs = ({ id, name, x, y, z, dir }) => ({ id, name, x, y, z, dir });
const still = (item) => room.floor.get(item.id)?.name === item.name;
const isAt = (target) => {
  const now = room.floor.get(target.id);
  return Boolean(now) && now.x === target.x && now.y === target.y && now.dir === target.dir && Math.abs(now.z - target.z) < 0.006;
};

// Stacking tiles that were put down and are not taken away yet, by room, so a stop or a reload does not leave them.
const ours = {
  all: () => ext.storage.get("tiles", {}),
  save(id, list) {
    const { [id]: gone, ...others } = this.all();
    ext.storage.set("tiles", list.length ? { ...others, [id]: list } : others);
  },
  here: () => (ours.all()[room.id] ?? []).filter(({ id, name, x, y }) => {
    const now = room.floor.get(id);
    return now?.name === name && now.x === x && now.y === y;
  }),
  add(id) {
    const { name, x, y } = room.floor.get(id);
    this.save(room.id, [...(this.all()[room.id] ?? []), { id, name, x, y }]);
  },
};
async function tidy() {
  const list = ours.here();
  const left = await pickUp(list.map(({ id }) => id), tick);
  ours.save(room.id, list.filter(({ id }) => left.has(id)));
  if (left.size) problem("Stacking tiles", `${left.size} are still in the room`);
}

// Nothing can be put where you stand.
async function stepAside(tiles) {
  const me = ext.game.me;
  if (!me || !room.door || !tiles.has(tileKey(me.x, me.y))) return;
  ext.game.walk(room.door.x, room.door.y);
  for (let wait = 0; wait < 40 && tiles.has(tileKey(ext.game.me?.x, ext.game.me?.y)); wait++) await sleep(250);
}
const often = (values) => [...values.reduce((times, value) => times.set(value, (times.get(value) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
// Lays stacking tiles, does something on them, and takes them away.
async function onCarpet(step, tiles, level, task) {
  const placer = new Placer();
  // A tile that is found after you left is one of the other room, and not ours.
  const { id: at } = room;
  const keep = (id) => room.id === at && ours.add(id);
  try {
    await step("Stacking tiles", ours.here().length);
    await tidy();
    await stepAside(new Set(tiles.keys()));
    if (tiles.size) await layCarpet(placer, tiles, level, keep);
    await task(placer);
  } finally {
    for (const id of placer.twice) if (room.floor.has(id)) keep(id);
    placer.close();
  }
  await step("Clean up", ours.here().length);
  await tidy();
}
// Every job in a room. After a stop the stacking tiles still go, when you are in that room.
async function job(title, steps, task) {
  const { id } = room;
  await run(title, steps, async (step) => {
    stay();
    if (!rights()) throw new Error("You can not build here");
    await task(step);
  });
  const { failed, note, problems } = work;
  if (failed && room.id === id && room.complete && !room.leaving && ours.here().length) {
    await run("Cleaning up", ["Clean up"], async (step) => {
      stay();
      await step("Clean up", ours.here().length);
      await tidy();
    });
    Object.assign(work, { title, failed, note, problems: [...problems, ...work.problems] });
  }
  return !failed;
}

// The tiles where furni ends up with other furni, or passes some that still has to leave.
function crowded(targets) {
  const on = new Map();
  for (const item of [...room.floor.values(), ...targets]) for (const [x, y] of tilesOf(item)) on.set(tileKey(x, y), (on.get(tileKey(x, y)) ?? new Set()).add(item.id));
  const tiles = new Set();
  for (const target of targets) for (const [x, y] of tilesOf(target)) if ([...on.get(tileKey(x, y))].some((id) => id !== target.id)) tiles.add(tileKey(x, y));
  return tiles;
}
async function putAt(target) {
  if (await moveTo(target.id, target)) return true;
  return STACKING.has(target.name) && Boolean(await setHeight(target.id, target.z));
}
const MOVING = ["Stacking tiles", "Furni", "Check", "Clean up"];
async function relocate(targets, step) {
  const moving = targets.filter((target) => still(target) && !isAt(target));
  const order = [...moving].sort((a, b) => STACKING.has(a.name) - STACKING.has(b.name) || a.z - b.z);
  const across = moving.some((target) => ["x", "y", "dir"].some((key) => room.floor.get(target.id)[key] !== target[key]));
  await onCarpet(step, across ? crowded(moving) : new Set(), often(moving.map(({ z }) => z)), async () => {
    await step("Furni", order.length);
    await each(order, 4, async (target) => {
      await putAt(target);
      tick();
    });
    await step("Check", targets.length);
    for (const target of targets) {
      if (!isAt(target) && still(target)) await putAt(target);
      if (!still(target)) problem(titleOf(target.name), "It is gone", where(target));
      else if (!isAt(target)) problem(titleOf(target.name), why(target), where(room.floor.get(target.id)));
      else if (target.stuck) problem(titleOf(target.name), "Does not turn", where(target));
      tick();
    }
  });
}
const why = (target) => {
  const now = room.floor.get(target.id);
  if (now.x !== target.x || now.y !== target.y) return "Could not be moved";
  return now.dir === target.dir ? "Its height was not taken" : "Did not turn";
};

// What was changed, to put it back. The last one is the first to go back.
const journal = ext.state({ entries: [] });
const lastOf = () => journal.entries.findLast(({ room: id }) => id === room.id) ?? null;
const forget = (entry) => (journal.entries = journal.entries.filter((each) => each !== entry));
const remember = (entry) => {
  const made = { room: room.id, at: Date.now(), ...entry };
  journal.entries = [...journal.entries, made].slice(-KEPT);
  return made;
};
async function change(title, targets) {
  const entry = remember({ title, before: targets.map(({ id }) => asItIs(room.floor.get(id))), after: targets });
  try {
    return await job(title, MOVING, (step) => relocate(targets, step));
  } finally {
    if (room.id === entry.room && room.complete && entry.before.every(isAt)) forget(entry);
  }
}
async function undo() {
  const same = await here();
  const entry = lastOf();
  if (!entry) throw new Error("There is nothing to undo");
  if (entry.placed) {
    const items = entry.placed.filter(still);
    if (!items.length) return void forget(entry);
    await agree(`Pick up the ${count(items.length)} furni you placed ${inRoom()}?`, "Pick up");
    same();
    const done = await job("Undoing", ["Furni"], async (step) => {
      await step("Furni", items.length);
      for (const id of await pickUp(items.map(({ id }) => id), tick)) problem(titleOf(room.floor.get(id)?.name ?? ""), "Could not be picked up", where(room.floor.get(id) ?? {}));
    });
    return void (done && forget(entry));
  }
  await agree(`Put ${count(entry.before.length)} furni back as it was ${inRoom()}?`, "Put back");
  same();
  if (await job("Undoing", MOVING, (step) => relocate(entry.before, step))) forget(entry);
}

async function moveArea(area, to, options, ask = true) {
  const items = inArea(area);
  if (!items.length) throw new Error("There is no furni there");
  const targets = plan(items, area, to, options);
  checkPlan(targets);
  if (ask) await agree(`Move ${count(items.length)} furni ${inRoom()}?`, "Move");
  return () => change("Moving", targets);
}
async function move({ what, ...options }) {
  const same = await here();
  if (what === "many") return moveMany(same, options);
  const from = what === "area" ? await askArea() : single(await askTile("Click the tile with the furni"));
  const to = await askTile(what === "area" ? "Click where the first corner goes" : "Click where it goes");
  same();
  const go = await moveArea(from, to, options);
  same();
  await go();
}
async function moveMany(same, options) {
  await agree(`Move everything on the tiles you click ${inRoom()}, until you stop?`, "Start");
  asking.busy = true;
  try {
    for (;;) {
      same();
      const from = single(await askTile("Click a tile with furni"));
      const to = await askTile("Click where it goes");
      same();
      const go = await moveArea(from, to, options, false).catch((error) => void ext.ui.toast(error.message));
      if (go && !(await go()) && work.note === "Stopped") throw new Stopped("Stopped");
    }
  } finally {
    asking.busy = false;
  }
}

// Presses that come while a height is being set are one change.
let goal = null;
async function lift(id, z) {
  if (!(z >= 0 && z <= TOO_HIGH)) throw new Error(`A height is from 0 to ${TOO_HIGH}`);
  const busy = Boolean(goal);
  if (work.busy && !busy) throw new Error(`${work.title} is still running`);
  goal = { id, z: round(z) };
  if (busy) return;
  try {
    while (goal && !isAt({ ...room.floor.get(goal.id), z: goal.z })) {
      const item = room.floor.get(goal.id);
      if (!item) throw new Error("That furni is gone");
      const target = { ...asItIs(item), z: goal.z };
      const entry = lastOf();
      if (entry?.lifted === item.id) entry.after = [target];
      else remember({ title: "Height", lifted: item.id, before: [asItIs(item)], after: [target] });
      const done = await job(titleOf(item.name), ["Height"], async () => {
        if (!(await putAt(target))) problem(titleOf(item.name), "Its height was not taken", where(item));
      });
      if (!done || (goal.z === target.z && goal.id === target.id)) break;
    }
  } finally {
    goal = null;
  }
}
const goalOf = (id) => (goal?.id === id ? goal.z : room.floor.get(id)?.z);

Object.assign(ext.parts, { job, onCarpet, relocate, crowded, change, undo, lastOf, journal, remember, forget, move, moveArea, lift, goalOf, ours, asItIs, where });
