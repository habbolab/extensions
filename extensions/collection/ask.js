const ext = oc.extension();
const { noCost, idOf, furniOf, linesOf, coloursOf, ownedOf, askPrices, offerOf, lookup, worthOf, readInventory, onVisit, FLOOR, WALL } = ext.parts;
const PAUSE = 700;
const SILENT = 3;

const stock = ext.state({ at: ext.storage.get("stock", {}).at ?? 0, busy: false, failed: false });
const job = ext.state({ busy: false, done: 0, total: 0, note: "" });
const wishes = ext.list("wishes", { persist: true, max: 200 });
const prices = new Map();
let inventory = ext.storage.get("stock", {}).keys ?? [];
let read = false;
let stopping = false;

let furni = [];
const sets = {};
const load = () => {
  const data = ext.game.engine?.sessionDataManager;
  if (furni.length || !data) return furni;
  furni = furniOf(data.getAllFloorItemDatas?.() ?? [], data.getAllWallItemDatas?.() ?? []);
  Object.assign(sets, { lines: linesOf(furni), colours: coloursOf(furni) });
  return furni;
};
const owned = () => ownedOf(inventory, ext.game.room, ext.game.me?.id);
const wished = () => load().filter((item) => wishes.find((key) => key === item.key));
const wish = (item) => {
  if (!wishes.remove((key) => key === item.key)) wishes.push(item.key);
};

async function readStock() {
  if (stock.busy) return;
  Object.assign(stock, { busy: true, failed: false });
  try {
    inventory = [...new Set((await readInventory()).map(({ wall, type }) => idOf(wall, type)))];
    read = true;
    ext.storage.set("stock", { at: Date.now(), keys: inventory });
    stock.at = Date.now();
  } catch (error) {
    stock.failed = true;
    ext.ui.toast(error.message);
  } finally {
    stock.busy = false;
  }
}
// Once every session, when the window needs it.
const wantStock = () => !read && !stock.busy && !stock.failed && ext.game.me?.id > 0 && readStock();

const wait = () => new Promise((done) => ext.setTimeout(done, PAUSE));
// The catalog first, the marketplace for what it does not sell. One furni at a time.
async function askCosts(items) {
  if (job.busy) return;
  const have = owned();
  const todo = items.filter((item) => !have.has(item.key) && !prices.has(item.key));
  stopping = false;
  Object.assign(job, { busy: true, done: 0, total: todo.length, note: "" });
  let silent = 0;
  try {
    for (const item of todo) {
      if (stopping) break;
      await askPrices([item]);
      const offer = offerOf(item);
      if (offer) prices.set(item.key, { cost: offer.cost, count: offer.count, from: "Catalog" });
      else if (!item.tradeable) prices.set(item.key, null);
      else {
        const found = await lookup({ category: item.wall ? WALL : FLOOR, typeId: item.typeId });
        silent = found ? 0 : silent + 1;
        if (silent === SILENT) throw new Error("No answer");
        if (found) prices.set(item.key, worthOf(found) ? { cost: { ...noCost(), credits: worthOf(found) }, count: 1, from: "Market" } : null);
        await wait();
      }
      job.done++;
    }
  } catch {
    job.note = "The hotel does not answer";
  } finally {
    job.busy = false;
  }
}
const stopAsking = () => (stopping = true);
onVisit((named) => named || stopAsking());

ext.parts = { ...ext.parts, stock, job, wishes, prices, sets, load, owned, wished, wish, readStock, wantStock, askCosts, stopAsking };
