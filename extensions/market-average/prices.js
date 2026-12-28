const ext = oc.extension();
// What furni goes for on the marketplace. An answer is kept for a while.
const KEEP = 15 * 60 * 1000;
const FLOOR = 1;
const WALL = 2;
const stats = new Map();
const asked = new Map();
const live = ext.state({ prices: 0 });

const keyOf = ({ category, typeId, extra = "" }) => `${category}:${typeId}${extra && `:${extra}`}`;
const known = (item) => {
  const found = item && stats.get(keyOf(item));
  return found && Date.now() - found.time < KEEP ? found : null;
};
// The answer names the furni but not which poster it is, so a furni has one question at a time.
const lookup = async (item, fresh = false) => {
  const { category, typeId, extra } = item;
  let waited = false;
  const id = `${category}:${typeId}`;
  while (asked.has(id)) waited = Boolean(await asked.get(id));
  const cached = known(item);
  if (cached && (!fresh || waited)) return cached;
  const where = (message) => {
    if (message.values.furniCategoryId !== category || message.values.furniTypeId !== typeId) return false;
    message.block();
    return true;
  };
  const asking = ext.packets.request("GetMarketplaceItemStats", extra ? [category, typeId, extra] : [category, typeId], "MarketplaceItemStats", { timeout: 6000, where }).then(
    ({ values }) => {
      const { averagePrice, offerCount, lowestCurrentPrice, dayOffsets = [], averagePrices = [], soldAmounts = [] } = values;
      const days = dayOffsets.map((day, at) => ({ day, price: averagePrices[at] ?? 0, sold: soldAmounts[at] ?? 0 })).sort((a, b) => a.day - b.day);
      stats.set(keyOf(item), { averagePrice, offerCount, lowestCurrentPrice, days, time: Date.now() });
      live.prices++;
      return stats.get(keyOf(item));
    },
    () => null,
  );
  asked.set(id, asking);
  try {
    return await asking;
  } finally {
    asked.delete(id);
  }
};
const isAsked = (item) => asked.has(`${item.category}:${item.typeId}`);

// What one is worth: the average, or the cheapest when none was sold lately.
const worthOf = (found) => found?.averagePrice || found?.lowestCurrentPrice || 0;

ext.parts = { ...ext.parts, live, keyOf, known, lookup, isAsked, worthOf, FLOOR, WALL };
