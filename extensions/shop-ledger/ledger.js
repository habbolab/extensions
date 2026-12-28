const ext = oc.extension();

const PAGE = 25;
const PAUSE = 600;
const PAGES = 200;
// The browser keeps only so much, so the oldest sales go first.
const KEPT = 6000;
const MANUAL = 0;

// A transaction is kept as [time, buyer id, buyer, kind, coins in, coins out, furni in, furni out].
const rowOf = (info) => {
  const stamp = Number(info.timestamp);
  return [stamp < 1e12 ? stamp * 1000 : stamp, info.userId, info.userName, info.transactionType, info.depositCoinsCount, info.withdrawCoinsCount, info.depositFurniCount, info.withdrawFurniCount];
};
// A sale: somebody else got furni from a chest through wired or a contract, and gave something for it.
const saleOf = ([at, buyerId, buyer, kind, coinsIn, coinsOut, furniIn, furniOut], owner) =>
  kind !== MANUAL && buyerId !== owner && furniOut > 0 && (coinsIn > coinsOut || furniIn > 0) ? { at, buyerId, buyer, furni: furniOut, credits: coinsIn - coinsOut, traded: furniIn } : null;
const salesOf = (room, owner) =>
  Object.entries(room?.tx ?? {})
    .map(([id, row]) => ({ ...saleOf(row, owner), id }))
    .filter((sale) => sale.at !== undefined)
    .sort((a, b) => b.at - a.at);
const totalsOf = (sales, since = 0) =>
  sales.filter((sale) => sale.at >= since).reduce((sum, sale) => ({ sales: sum.sales + 1, furni: sum.furni + sale.furni, credits: sum.credits + sale.credits }), { sales: 0, furni: 0, credits: 0 });
const trimmed = (rooms, kept = KEPT) => {
  const all = Object.values(rooms).flatMap((room) => Object.entries(room.tx).map(([id, row]) => [row[0], id, room]));
  if (all.length <= kept) return rooms;
  for (const [, id, room] of all.sort((a, b) => b[0] - a[0]).slice(kept)) delete room.tx[id];
  return rooms;
};

const state = ext.state({ version: 0, busy: false, step: "", note: "" });
const me = () => ext.game.me?.id ?? 0;
const key = () => `ledger:${oc.session?.server ?? ""}:${me()}`;
// The ledger of one account in this browser.
let held = null;
const rooms = () => {
  if (!me()) return {};
  if (held?.key !== key()) held = { key: key(), rooms: ext.storage.get(key(), {}) };
  return held.rooms;
};
const save = () => {
  if (held) ext.storage.set(held.key, trimmed(held.rooms));
  state.version++;
};

const names = new Map();
ext.own(oc.onMessage("GetGuestRoomResult", ext.guard(({ data }) => {
  if (!data?.flatId) return;
  names.set(data.flatId, data.roomName);
  const room = held?.rooms[data.flatId];
  if (room && room.name !== data.roomName) {
    room.name = data.roomName;
    save();
  }
}, "reading a room name")));

const here = () => (ext.game.room?.isOwner ? ext.game.room.id : 0);
const roomOf = (id) => {
  const all = rooms();
  if (!all[id]) {
    all[id] = { name: names.get(id) ?? "", read: 0, whole: false, tx: {}, chests: [] };
    if (!names.has(id)) ext.packets.send("GetGuestRoom", id, 0, 0);
  }
  return all[id];
};
// Adds what is new of a page of the log and says how much that was.
const add = (logs) => {
  let added = 0;
  for (const info of logs) {
    if (info.flatId !== here()) continue;
    const room = roomOf(info.flatId);
    const id = String(info.transactionId);
    if (room.tx[id]) continue;
    room.tx[id] = rowOf(info);
    added++;
  }
  return added;
};

// The answer to our own question is kept from the game, which would open its log window for it.
let waiting = null;
ext.packets.intercept("in", "WiredTransactionLogList", (message) => {
  const { logs } = message.values;
  if (waiting && logs.logListType === 1 && logs.currentPage === waiting.page) {
    message.block();
    return waiting.done({ total: logs.totalLogs, list: [...logs.logs] });
  }
  // What you look up yourself counts too.
  if (me() && add([...logs.logs])) save();
});
const ask = (page) =>
  new Promise((done) => {
    const over = (answer) => {
      stop();
      waiting = null;
      done(answer);
    };
    const stop = ext.setTimeout(() => over(null), 5000);
    waiting = { page, done: over };
    ext.packets.send("WiredTransactionGetRoomLogs", PAGE, page);
  });

let stopped = false;
const stop = () => (stopped = true);
// Newest first, until what comes is known already, or to the end when the end was never reached.
const read = async () => {
  const id = here();
  if (state.busy || !id) return;
  stopped = false;
  Object.assign(state, { busy: true, note: "", step: "Reading page 1" });
  const room = roomOf(id);
  for (let page = 1; page <= PAGES; page++) {
    const answer = await ask(page);
    if (stopped) state.note = "Stopped";
    else if (here() !== id) state.note = "You left the room";
    else if (!answer) state.note = "The hotel did not answer";
    if (state.note) break;
    const added = add(answer.list);
    const pages = Math.ceil(answer.total / PAGE);
    room.read = Date.now();
    if (page >= pages || page === PAGES) room.whole = true;
    save();
    if (page >= pages || (!added && room.whole)) break;
    state.step = `Reading page ${page + 1} of ${pages}`;
    await new Promise((done) => ext.setTimeout(done, PAUSE));
  }
  state.busy = false;
};

// Stock: the number on every chest of yours in this room, and what was in it when you last had it open.
const contents = new Map();
const chestsHere = () => {
  const id = here();
  const data = oc.class("RoomObjectVariableEnum")?.FURNITURE_DATA;
  return (id ? ext.game.room.furni : [])
    .filter((item) => !item.wall && item.ownerId === me())
    .map((item) => {
      const map = ext.game.engine.getRoomObject(id, item.id, 10)?.getModel()?.getStringToStringMap(data);
      const count = map?.getValue("contents_count");
      if (count == null || count === "") return null;
      return { id: item.id, name: map.getValue("chest_name") || item.name, coins: /coin/.test(item.className), count: Number(count) };
    })
    .filter(Boolean);
};
const look = () => {
  const chests = chestsHere();
  const id = here();
  if (!chests.length && !rooms()[id]) return;
  const room = roomOf(id);
  const known = new Map(room.chests.map((chest) => [chest.id, chest.kinds]));
  const now = chests.map((chest) => ({ ...chest, ...((contents.get(chest.id) ?? known.get(chest.id)) && { kinds: contents.get(chest.id) ?? known.get(chest.id) }) }));
  if (JSON.stringify(now) === JSON.stringify(room.chests)) return;
  room.chests = now;
  save();
};

const kindsOf = (items) => {
  const data = ext.game.engine?.sessionDataManager;
  const kinds = {};
  for (const { type } of items) {
    const furni = type.isWallItem ? data?.getWallItemData(type.typeId) : data?.getFloorItemData(type.typeId);
    const name = furni?.localizedName || "Furni";
    kinds[name] = (kinds[name] ?? 0) + 1;
  }
  return kinds;
};
const loading = new Map();
ext.own(oc.onMessage("ItemsChestContentsChunk", ext.guard(({ chestId, fragmentNo, totalFragments, storageChunk }) => {
  if (fragmentNo === 0) loading.set(chestId, []);
  loading.get(chestId)?.push(...(storageChunk ?? []));
  if (fragmentNo < totalFragments - 1 || !loading.has(chestId)) return;
  contents.set(chestId, kindsOf(loading.get(chestId)));
  loading.delete(chestId);
  look();
}, "reading a chest")));
ext.own(ext.game.watch(ext.guard(look, "looking at the chests")));
// A chest has its number only once the game has drawn it, which the room does not tell.
ext.setInterval(look, 3000);

const forget = (id) => {
  delete rooms()[id];
  save();
};

ext.parts = { ...ext.parts, state, rooms, salesOf, saleOf, totalsOf, trimmed, rowOf, here, read, stop, look, forget, names };
