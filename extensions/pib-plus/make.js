const ext = oc.extension();
const { WALL, run, stay, gate, ask, tick, problem, work, Stopped, readInventory, roomId, roomName, rights, onVisit, forPhoto, leaveOut } = ext.parts;
const { writePlace, pointOf, move, inSight, vector, items, draft, putBack, wallChanged } = ext.parts;

const NOTE = /^post[._]it/;
const MOST_UNDO = 20;
const GHOST = 80_000_000;
const REFUSALS = 3;

const isNote = (className) => NOTE.test(className ?? "");
const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const mine = ({ ownerId }) => ownerId === ext.game.me?.id;
const mayMove = (item) => rights() || mine(item);
const sure = async (question, yes) => {
  if (!(await ext.ui.confirm(question, { title: roomName(), yes, no: "Cancel" }))) throw new Stopped("Stopped");
  await gate();
};
const refusals = () => {
  let row = 0;
  return (what, why) => {
    row = why ? row + 1 : 0;
    if (why) problem(what, why);
    if (row >= REFUSALS) throw new Error("The hotel refuses it here");
  };
};

const undo = ext.state({ steps: [] });

// Sends the moves one by one. What the hotel does not take goes back on your screen.
async function sendMoves(moves, title, keep) {
  if (work.busy) return;
  await run(title, ["Moving"], async (step) => {
    const room = roomId();
    stay();
    await sure(`Move ${many(moves.length, "wall item")} in ${roomName()}?`, "Move");
    await step("Moving", moves.length);
    const done = [];
    const refused = refusals();
    try {
      for (const { id, type, from, to } of moves) {
        await gate();
        const item = items().find((each) => each.id === id && each.type === type);
        if (item && mayMove(item)) {
          const answer = await ask("move", "MoveWallItem", [id, WALL, writePlace(to)], "ItemUpdate", { where: ({ values }) => values.data?.id === id, tries: 2 }).catch((error) => {
            if (error instanceof Stopped) throw error;
            return null;
          });
          if (answer) {
            done.push({ id, type, from, to });
            draft.delete(id);
          }
          refused(item.name, answer ? "" : "Not moved");
        }
        tick();
      }
    } finally {
      if (keep && done.length) undo.steps = [...undo.steps, { room, moves: done }].slice(-MOST_UNDO);
      putBack(moves.map(({ id }) => id));
    }
  });
}
const sendDraft = () => {
  const known = new Map(items().map((item) => [item.id, item]));
  const moves = [...draft].filter(([id]) => known.has(id)).map(([id, { from, to }]) => ({ id, type: known.get(id).type, from, to }));
  return moves.length ? sendMoves(moves, "Moving wall items", true) : null;
};
const lastStep = () => undo.steps.findLast(({ room }) => room === roomId());
async function undoLast() {
  const last = lastStep();
  if (!last || work.busy) return;
  putBack();
  await sendMoves(last.moves.map(({ id, type, from, to }) => ({ id, type, from: to, to: from })), "Moving back", false);
  if (!work.failed) undo.steps = undo.steps.filter((each) => each !== last);
}

// Wall items in your inventory, by kind. A pad of notes is one item with a number of notes in it.
const bag = ext.state({ kinds: [], read: false, reading: false });
async function readBag() {
  if (bag.reading) return;
  bag.reading = true;
  try {
    const kinds = new Map();
    for (const { id, type, wall, state } of await readInventory()) {
      const info = wall && ext.parts.data()?.getWallItemData(type);
      if (!info || /^(wallpaper|floor|landscape)/.test(info.className)) continue;
      const note = isNote(info.className);
      const key = `${type} ${note ? "" : state}`;
      const name = (info.className === "poster" && ext.ui.windowManager?.localization?.getLocalization?.(`poster_${state}_name`)) || info.localizedName || info.className;
      if (!kinds.has(key)) kinds.set(key, { key, type, name, note, data: note ? "FFFF33" : state, own: [], count: 0 });
      const kind = kinds.get(key);
      const count = note ? Math.max(1, Number(state) || 1) : 1;
      kind.own.push({ id, count });
      kind.count += count;
    }
    Object.assign(bag, { read: true, kinds: [...kinds.values()].sort((a, b) => b.note - a.note || b.count - a.count) });
  } catch (error) {
    ext.fail(error, "reading your inventory");
  } finally {
    bag.reading = false;
  }
}

// The same thing many times, one for each cell of a drawing.
const placesOf = (cells, start, { pitch, slant }) => {
  const fall = start.side === "r" ? 0.5 : -0.5;
  return cells.map(([x, y]) => inSight(move(start, x * pitch, y * pitch + (slant ? Math.round(x * pitch * fall) : 0))));
};
let ghosts = { room: 0, kind: "", count: 0 };
const clearGhosts = (down = 0) => {
  const { engine } = ext.game;
  if (ghosts.room === roomId()) for (let at = down; at < ghosts.count; at++) engine?.disposeObjectWallItem(ghosts.room, -GHOST - at);
  ghosts.count = Math.min(down, ghosts.count);
};
function showGhosts(kind, places) {
  const { engine } = ext.game;
  const room = roomId();
  if (ghosts.room !== room || ghosts.kind !== kind.key) clearGhosts();
  Object.assign(ghosts, { room, kind: kind.key });
  clearGhosts(places.length);
  places.forEach((place, at) => {
    const spot = vector(pointOf(place));
    const turned = vector({ x: place.side === "r" ? 180 : 90, y: 0, z: 0 });
    const ghost = at < ghosts.count ? engine.getRoomObject(room, -GHOST - at, WALL) : null;
    if (ghost) {
      ghost.setLocation(spot);
      ghost.setDirection(turned);
    } else engine.addObjectWallItem(room, -GHOST - at, kind.type, spot, turned, Number(kind.data) || 0, kind.data);
    (ghost ?? engine.getRoomObject(room, -GHOST - at, WALL))?.getModelController()?.setNumber("furniture_wired_click_through", 1);
  });
  ghosts.count = places.length;
}
ext.own(() => clearGhosts());
forPhoto((engine) => {
  const { room, count } = ghosts;
  if (room !== roomId() || !count) return;
  const holes = (on) => Array.from({ length: count }, (_, at) => engine.updateObjectRoomWindow(room, -GHOST - at, on));
  holes(false);
  const shown = leaveOut((object) => object.getId() <= -GHOST && object.getId() > -GHOST - count);
  return () => {
    shown();
    holes(true);
  };
});

// What was placed is remembered, so it can be picked up again later on.
const made = ext.state({ jobs: [] }, { persist: "made" });
const jobsHere = () => made.jobs.filter(({ room }) => room === roomId());
const standing = () => {
  const here = new Map(items().map((item) => [item.id, item]));
  return jobsHere().flatMap(({ ids, type, note }) => ids.filter((id) => here.get(id)?.type === type).map((id) => ({ id, type, note, name: here.get(id).name })));
};

async function place(kind, places) {
  if (work.busy) return;
  await run(`Placing ${kind.name}`, ["Placing"], async (step) => {
    const room = roomId();
    stay();
    await sure(`Place ${places.length} x ${kind.name} in ${roomName()}?`, "Place");
    clearGhosts();
    await step("Placing", places.length);
    const ids = [];
    const off = ext.packets.intercept("in", "ItemAdd", ({ values: { data } }) => {
      if (data?.type === kind.type && mine(data)) ids.push(data.id);
    });
    const own = kind.own.map((each) => ({ ...each }));
    const refused = refusals();
    try {
      for (const spot of places) {
        const source = own.find(({ count }) => count > 0);
        if (!source) throw new Error("You have no more of them");
        const at = writePlace(spot);
        const message = kind.note ? ["PlacePostIt", [source.id, at]] : ["PlaceObject", [source.id, WALL, at, 0, 0, 0]];
        const answer = await ask("place", ...message, "ItemAdd", { where: ({ values: { data } }) => data?.type === kind.type && mine(data), tries: 1 }).catch((error) => {
          if (error instanceof Stopped) throw error;
          return null;
        });
        if (answer) source.count--;
        refused(kind.name, answer ? "" : "Not placed");
        tick();
      }
    } finally {
      off();
      if (ids.length) made.jobs = [...made.jobs, { room, type: kind.type, note: kind.note, ids }].slice(-MOST_UNDO);
    }
  });
  await readBag();
}

async function pickUp() {
  if (work.busy) return;
  await run("Picking up", ["Picking up"], async (step) => {
    stay();
    const found = standing();
    const notes = found.filter(({ note }) => note).length;
    const rest = found.length - notes;
    const parts = [rest && `Pick up ${many(rest, "wall item")}`, notes && `${rest ? "throw" : "Throw"} away ${many(notes, "sticky note")}`].filter(Boolean);
    await sure(`${parts.join(" and ")} in ${roomName()}?${notes ? " Notes do not come back to your inventory." : ""}`, notes ? "Throw away" : "Pick up");
    await step("Picking up", found.length);
    const refused = refusals();
    for (const { id, type, note, name } of found) {
      await gate();
      if (items().some((item) => item.id === id && item.type === type)) {
        const message = note ? ["RemoveItem", [id]] : ["PickupObject", [id, WALL, true]];
        const answer = await ask("pickup", ...message, "ItemRemove", { where: ({ values }) => Number(values.itemId) === id, tries: 2 }).catch((error) => {
          if (error instanceof Stopped) throw error;
          return null;
        });
        refused(name, answer ? "" : "Not picked up");
      }
      tick();
    }
    const left = new Set(standing().map(({ id }) => id));
    made.jobs = made.jobs.map((job) => (job.room === roomId() ? { ...job, ids: job.ids.filter((id) => left.has(id)) } : job)).filter(({ ids }) => ids.length);
  });
  await readBag();
}

onVisit((named) => {
  if (named) return;
  draft.clear();
  Object.assign(ghosts, { room: 0, count: 0 });
  wallChanged();
});

Object.assign(ext.parts, { isNote, many, mayMove, undo, lastStep, sendDraft, undoLast, bag, readBag, placesOf, showGhosts, clearGhosts, made, standing, placeMany: place, pickUpMade: pickUp });
