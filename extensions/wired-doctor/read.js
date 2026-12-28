const ext = oc.extension();
const { room, rights, readBox, readObject, readVariables, each, run, tick, stayWhile, work, turn, check } = ext.parts;

// Boxes of other stacks that can start one.
const STARTERS = /^wf_act_(neg_)?(send_signal|call_stacks)$/;
const read = new Map();
const forget = (id) => (id === undefined ? read.clear() : read.delete(id));
// The hotel answers for those who may see the wired of a room.
const canRead = () => rights() && Boolean(ext.game.engine?.roomEvents?.wiredMenu?.hasReadPermission);

async function limits() {
  const found = [];
  const answer = async (name, reply) => {
    await turn("other");
    const waiting = ext.packets.waitFor("in", reply, { timeout: 2500 });
    oc.send(name);
    return (await waiting.catch(() => null))?.values;
  };
  const stats = (await answer("WiredGetRoomStats", "WiredRoomStats"))?.roomStats;
  if (stats) {
    const { executionCost: used, executionCostCap: cap, isHeavy } = stats;
    if (cap && used >= cap) found.push({ level: "false", box: "Room", text: `Wired is at its limit, ${Math.round(used)} of ${Math.round(cap)}` });
    else if (cap) found.push({ level: "note", box: "Room", text: `Wired use ${Math.round(used)} of ${Math.round(cap)}${isHeavy ? ", marked heavy" : ""}` });
  }
  const errors = (await answer("WiredGetErrorLogs", "WiredErrorLogs"))?.errors ?? [];
  for (const { errorName, throwCount } of [...errors].slice(0, 5)) if (throwCount > 0) found.push({ level: "note", box: "Room", text: `${errorName}, ${throwCount} times` });
  return found;
}

// Reads a stack and what bears on it, and says what was found. Null when it was stopped or the room changed.
async function examine(stack) {
  const { id } = room;
  return run("Reading", ["Boxes"], async (step) => {
    const still = () => room.id === id && !room.leaving && ext.game.room?.id === id;
    stayWhile(still);
    const missed = [];
    const keep = async (box) => {
      if (!read.has(box.id)) {
        const def = await readBox(box.id);
        if (!still()) return;
        if (def) read.set(box.id, { ...def, name: box.name });
      }
      tick();
    };
    await step("Boxes", stack.boxes.length);
    await each(stack.boxes, 3, keep);
    const boxes = stack.boxes.map((box) => read.get(box.id)).filter(Boolean);
    for (const box of stack.boxes) if (!read.has(box.id)) missed.push(box.id);

    const lonely = !boxes.some(({ kind }) => kind === "trigger");
    const signalled = boxes.some(({ name }) => name === "wf_trg_recv_signal");
    const starters = lonely || signalled ? [...room.floor.values()].filter(({ name }) => STARTERS.test(name)) : [];
    if (starters.length) await step("Other stacks", starters.length);
    await each(starters, 6, keep);
    const others = { boxes: starters.map((box) => read.get(box.id)).filter(Boolean), all: starters.every((box) => read.has(box.id)) };

    const variables = boxes.some(({ vars }) => vars.length) ? await readVariables().catch(() => null) : null;
    const values = new Map();
    const wanted = new Set(boxes.filter(({ name, ints, vars }) => /^wf_cnd_.*var/.test(name) && vars.length && ints[0] === 0).flatMap(({ items }) => items.filter((item) => room.floor.has(item))));
    if (wanted.size) await step("Variables", wanted.size);
    await each([...wanted].slice(0, 40), 3, async (item) => {
      const found = await readObject(item);
      if (found) values.set(item, found);
      tick();
    });

    const view = { floor: room.floor, wall: room.wall, users: ext.game.room.users, owner: ext.game.room.isOwner, now: Date.now() };
    const found = check({ stack: boxes, missed, others, room: view, variables: variables?.size ? variables : null, values });
    return [...found, ...(await limits())];
  });
}

Object.assign(ext.parts, { read, forget, canRead, examine, busy: () => work.busy });
