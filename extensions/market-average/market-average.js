const ext = oc.extension();
const KEEP = 15 * 60 * 1000;
const stats = new Map();
const waiting = new Map();
const asked = new Map();
let shown = null;

const keyOf = (category, typeId) => `${category}:${typeId}`;
const line = (found) =>
  !found ? "" : found.offerCount || found.averagePrice ? `Marketplace: ${found.averagePrice} credits on average, ${found.offerCount} for sale${found.lowestCurrentPrice ? `, from ${found.lowestCurrentPrice}` : ""}.` : "Marketplace: not sold there lately.";

ext.packets.intercept("in", "MarketplaceItemStats", (message) => {
  const key = keyOf(message.values.furniCategoryId, message.values.furniTypeId);
  if (!waiting.has(key)) return;
  message.block();
  stats.set(key, { ...message.values, time: Date.now() });
  waiting.get(key)();
});

const lookup = (category, typeId) => {
  const key = keyOf(category, typeId);
  const cached = stats.get(key);
  if (cached && Date.now() - cached.time < KEEP) return Promise.resolve(cached);
  if (!asked.has(key)) {
    asked.set(key, new Promise((done) => {
      waiting.set(key, done);
      ext.packets.send("GetMarketplaceItemStats", category, typeId);
      ext.setTimeout(done, 6000);
    }).then(() => {
      waiting.delete(key);
      asked.delete(key);
      return stats.get(key) ?? null;
    }));
  }
  return asked.get(key);
};

ext.wrap("InfoStandFurniView", "update", function (next, data, ...args) {
  const result = next(data, ...args);
  shown = data;
  if (data?.tradeable && data.classId > 0 && !data.isNft) {
    const view = this;
    lookup(data.isWallItem ? 2 : 1, data.classId).then((found) => {
      if (shown === data && found) view.description = `${data.description ?? ""}\n\n${line(found)}`;
    });
  }
  return result;
});
