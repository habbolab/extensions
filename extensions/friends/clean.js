const ext = oc.extension();
const { store, plural } = ext.parts;

const PACE = { ask: 1200, remove: 1500 };
const ANSWER = 6000;
const SILENT = 3;

// One thing at a time, one friend after the other.
const job = ext.state({ kind: "", done: 0, total: 0, note: "" });
let stopping = "";
const stop = (why = "Stopped") => job.kind && (stopping = why);
const sleep = (ms) => new Promise((done) => ext.setTimeout(done, ms));

async function each(kind, ids, run) {
  if (job.kind) return;
  const room = ext.game.room?.id;
  let silent = 0;
  stopping = "";
  Object.assign(job, { kind, done: 0, total: ids.length, note: "" });
  try {
    for (const id of ids) {
      if (ext.game.room?.id !== room) stop("Stopped, you went to another room");
      if (stopping) break;
      const answered = await run(id);
      silent = answered ? 0 : silent + 1;
      if (silent === SILENT) stop("The hotel does not answer");
      job.done++;
      if (job.done < job.total && !stopping) await sleep(PACE[kind]);
    }
  } finally {
    Object.assign(job, { kind: "", note: stopping });
  }
}
// Sends, and tells whether the answer came.
const answered = async (send, name, where) => {
  const reply = ext.packets.waitFor("in", name, { where, timeout: ANSWER });
  send();
  return reply.then(() => true, () => false);
};

const ask = (days) =>
  each("ask", store.unasked(days).map(({ id }) => id), async (id) => {
    if (!store.live.has(id)) return true;
    return answered(() => ext.packets.send("GetExtendedProfile", id, false), "ExtendedProfile", ({ values }) => values.data?.userId === id);
  });

const remove = (ids, days) =>
  each("remove", ids, async (id) => {
    const friend = store.live.get(id);
    // Who came online in the meantime stays, also when gone again by now.
    if (!store.idle(days).includes(friend)) return true;
    const { last, note } = store.person(id);
    const gone = await answered(() => ext.packets.send(`{out:RemoveFriend}{i:1}{i:${id}}`), "FriendListUpdate", ({ values }) => values.removedFriendIds.includes(id));
    if (gone) {
      store.removed.unshift({ id, name: friend.name, last, note, at: Date.now() });
      store.save("removed");
    }
    return gone;
  });

const listed = (rows) => rows.map(({ name, last }) => [name, last && new Date(last).toISOString().slice(0, 10)].filter(Boolean).join("\t")).join("\n");
const askFirst = (number, span) => ext.ui.confirm(`Remove ${plural(number, "friend")}, not online for ${span}? They do not come back by themselves.`, { yes: "Remove" });

ext.on("disconnect", () => stop("The connection was lost"));

ext.parts = { ...ext.parts, job, stop, ask, remove, listed, askFirst };
