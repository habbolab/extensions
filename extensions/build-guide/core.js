const ext = oc.extension();

class Stopped extends Error {}

// The hotel drops messages of one kind that come faster than this. Milliseconds, measured in 2026.
const PACE = { place: 165, move: 75, pickup: 105, open: 155, save: 230, set: 215, height: 120, label: 330, other: 130 };
const ANSWER = 2800;

const work = ext.state({ busy: false, paused: false, title: "", step: "", done: 0, total: 0, note: "", failed: false, steps: [], problems: [], since: 0 });
let job = null;

const sleep = (ms) => new Promise((done) => ext.setTimeout(done, ms));
const gate = async () => {
  while (job?.paused && !job.stopped) await sleep(200);
  if (job?.stopped) throw new Stopped("Stopped");
  for (let wait = 0; job?.here && !job.here(); wait++) {
    if (wait === 60) throw new Error("You are not in the room any more");
    await sleep(200);
  }
};
// Wired can send you to another room, where furni can have the same ids.
const stayWhile = (here) => job && (job.here = here);

const free = {};
const halted = () => job && (job.paused || job.stopped || (job.here && !job.here()));
async function turn(kind) {
  // Stop, Pause and leaving the room also count for what is waiting for its turn, and after a pause it queues again.
  do {
    await gate();
    const now = Date.now();
    const at = Math.max(now, free[kind] ?? 0);
    free[kind] = at + (PACE[kind] ?? PACE.other);
    if (at > now) await sleep(at - now);
  } while (halted());
}
async function send(kind, name, ...args) {
  await turn(kind);
  if (oc.send(name, ...args) === false) throw new Error(`${name} was not sent`);
}

// Sends until the hotel answers. Only for messages that may be sent twice.
async function ask(kind, name, args, answer, { where, tries = 3, timeout = ANSWER } = {}) {
  let problem;
  for (let at = 0; at < tries; at++) {
    await turn(kind);
    const reply = ext.packets.waitFor("in", answer, { where, timeout: timeout + at * 1000 });
    oc.send(name, ...args);
    try {
      return await reply;
    } catch (error) {
      problem = error;
    }
  }
  throw problem;
}

async function each(items, width, run) {
  const waiting = [...items];
  let failure = null;
  const worker = async () => {
    while (waiting.length && !failure) await run(waiting.shift()).catch((error) => {
      failure = error;
      throw error;
    });
  };
  // After a stop, what is on its way still comes in before it is over.
  const ends = await Promise.allSettled(Array.from({ length: Math.min(width, waiting.length) }, worker));
  const failed = ends.find(({ status }) => status === "rejected");
  if (failed) throw failed.reason;
}

// One thing at a time. The task gets a step(name, total) and calls tick() for every part that is done.
async function run(title, steps, task) {
  if (job) throw new Error(`${work.title} is still running`);
  job = { paused: false, stopped: false };
  Object.assign(work, { busy: true, paused: false, failed: false, title, step: steps[0] ?? "", done: 0, total: 0, note: "", problems: [], since: Date.now(), steps: steps.map((name) => ({ name, state: "" })) });
  const finish = (state) => (work.steps = work.steps.map((each) => (each.name === work.step ? { ...each, state } : each)));
  const step = async (name, total = 0) => {
    await gate();
    finish("done");
    Object.assign(work, { step: name, done: 0, total });
  };
  try {
    const result = await task(step);
    finish("done");
    work.note = "Done";
    return result;
  } catch (error) {
    finish(error instanceof Stopped ? "stopped" : "failed");
    Object.assign(work, { failed: true, note: error instanceof Stopped ? "Stopped" : String(error?.message ?? error) });
    if (!(error instanceof Stopped)) ext.fail(error, title.toLowerCase());
    return null;
  } finally {
    job = null;
    Object.assign(work, { busy: false, paused: false });
  }
}
const tick = (by = 1) => (work.done += by);
const problem = (what, why, where = null) => (work.problems = [...work.problems, { what, why, where, key: work.problems.length }]);
const pause = (on) => {
  if (!job) return;
  job.paused = on;
  work.paused = on;
};
const stop = () => job && (job.stopped = true);

const data = () => ext.game.engine?.sessionDataManager;
const hotel = () => String(oc.session?.server ?? "hhus").slice(2).replace(/^us$/, "com").replace(/^br$/, "com.br").replace(/^tr$/, "com.tr");
// A furni by its full name, such as "chair*3".
const furni = (name) => {
  const [base, color = 0] = String(name).split("*");
  return data()?.getFloorItemDataByName(base, Number(color)) ?? null;
};
const wallFurni = (name) => {
  const [base, color = 0] = String(name).split("*");
  return data()?.getWallItemDataByName(base, Number(color)) ?? null;
};
const nameOf = (typeId, wall = false) => (wall ? data()?.getWallItemData(typeId) : data()?.getFloorItemData(typeId))?.fullName ?? `type_${typeId}`;
const titleOf = (name, wall = false) => (wall ? wallFurni(name) : furni(name))?.localizedName || name;
const sizeOf = (name, dir = 0) => {
  const found = furni(name);
  const [w, h] = [found?.tileSizeX || 1, found?.tileSizeY || 1];
  return dir % 4 === 2 ? [h, w] : [w, h];
};
const tilesOf = ({ name, x, y, dir }) => {
  const [w, h] = sizeOf(name, dir);
  return Array.from({ length: w * h }, (_, at) => [x + (at % w), y + Math.floor(at / w)]);
};

// Only Builders Club members can change a floor, and place its blocks.
const isMember = () => (ext.game.engine?.catalog?.builderSecondsLeft ?? 0) > 0;

const NOTE = /^post_it/;

ext.parts = { ...ext.parts, NOTE, Stopped, work, sleep, gate, stayWhile, turn, send, ask, each, run, tick, problem, pause, stop, data, hotel, furni, wallFurni, nameOf, titleOf, sizeOf, tilesOf, isMember, ANSWER };
