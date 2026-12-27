const ext = oc.extension();
const { lookup, inRoom, known, worthOf, keyOf } = ext.parts;
const PAUSE = 1500;
const EVERY = 30_000;
const MOST = 50;
const SILENT = 3;

const watched = ext.list("watch", { persist: true });
const job = ext.state({ busy: false, done: 0, total: 0, room: 0, note: "" });
const told = new Map();
let stopping = false;
const money = (number) => (number ?? 0).toLocaleString("en");

// Asks what the furni of the room is worth, one at a time.
const askRoom = async () => {
  if (job.busy || !ext.game.room) return;
  const room = ext.game.room.id;
  const items = inRoom().filter((item) => !known(item));
  stopping = false;
  Object.assign(job, { busy: true, done: 0, total: items.length, room, note: "" });
  let silent = 0;
  try {
    for (const item of items) {
      if (stopping || ext.game.room?.id !== room) break;
      silent = (await lookup(item)) ? 0 : silent + 1;
      if (silent === SILENT) {
        job.note = "The marketplace does not answer";
        break;
      }
      job.done++;
      if (job.done < items.length) await new Promise((done) => ext.setTimeout(done, PAUSE));
    }
  } finally {
    job.busy = false;
  }
};
const stopRoom = () => (stopping = true);
ext.game.on("roomLeave", stopRoom);

const check = (item, found) => {
  const { lowestCurrentPrice: lowest, offerCount } = found;
  const key = keyOf(item);
  watched.update((one) => keyOf(one) === key, { lowest: offerCount ? lowest : 0, count: offerCount, at: found.time });
  if (!offerCount || !lowest || lowest > item.price) return told.delete(key);
  if (told.get(key) === lowest) return;
  told.set(key, lowest);
  ext.ui.toast(`${item.name} is for sale for ${money(lowest)} credits`, { duration: 10_000 });
};
const watch = (item) => {
  const key = keyOf(item);
  if (watched.find((one) => keyOf(one) === key)) return true;
  if (watched.length >= MOST) {
    ext.ui.toast(`You can watch ${MOST} furni`);
    return false;
  }
  const found = known(item);
  const { category, typeId, extra, name, className } = item;
  watched.push({ category, typeId, ...(extra && { extra }), name, className, price: worthOf(found), lowest: found?.offerCount ? found.lowestCurrentPrice : 0, count: found?.offerCount ?? 0, at: found?.time ?? 0 });
  return true;
};
const unwatch = (item) => {
  told.delete(keyOf(item));
  watched.remove((one) => keyOf(one) === keyOf(item));
};
// The furni that was asked about longest ago, one every half minute.
const next = async () => {
  if (job.busy || !(ext.game.me?.id > 0)) return;
  const [item] = [...watched].sort((a, b) => a.at - b.at);
  if (!item) return;
  const found = await lookup(item, true);
  const still = watched.find((one) => keyOf(one) === keyOf(item));
  if (!still) return;
  if (found) check(still, found);
  else watched.update((one) => one === still, { at: Date.now() });
};
ext.setInterval(next, EVERY);

ext.parts = { ...ext.parts, watched, job, askRoom, stopRoom, watch, unwatch, next, money, MOST };
