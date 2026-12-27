const ext = oc.extension();
const KEEP = 15 * 60 * 1000;
const FLOOR = 1;
const WALL = 2;
const BUILDERS_CLUB = 2147418112;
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

const line = (found) => {
  if (!found) return "";
  if (!found.offerCount && !found.averagePrice) return "Marketplace: not sold lately";
  const offers = `${found.offerCount} for sale${found.lowestCurrentPrice ? `, lowest ${found.lowestCurrentPrice}` : ""}`;
  return found.averagePrice ? `Marketplace: ${found.averagePrice} on average\n${offers}` : `Marketplace: ${offers}`;
};
// What one is worth: the average, or the cheapest when none was sold lately.
const worthOf = (found) => found?.averagePrice || found?.lowestCurrentPrice || 0;

const session = () => ext.game.engine?.sessionDataManager;
const sellable = (data) => Boolean(data?.tradeable) && !/^nft_/.test(data.className);
let all = [];
const allFurni = () => {
  if (all.length || !session()) return all;
  const read = (list, category) =>
    (list ?? []).filter((data) => sellable(data) && data.className !== "poster" && data.localizedName).map((data) => ({ category, typeId: data.id, name: data.localizedName, className: data.fullName }));
  all = [...read(session().getAllFloorItemDatas?.(), FLOOR), ...read(session().getAllWallItemDatas?.(), WALL)].sort((a, b) => a.name.localeCompare(b.name));
  return all;
};
const search = (words, most = 200) => {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return [];
  const rank = ({ name, className }) => (name.toLowerCase() === wanted ? 0 : name.toLowerCase().startsWith(wanted) ? 1 : name.toLowerCase().includes(wanted) ? 2 : className.toLowerCase().includes(wanted) ? 3 : 4);
  return allFurni().map((item) => [rank(item), item]).filter(([at]) => at < 4).sort(([a], [b]) => a - b).slice(0, most).map(([, item]) => item);
};

// The furni of the room that can be sold, counted by kind. Builders Club furni is not the owner's to sell.
const inRoom = () => {
  const kinds = new Map();
  const room = ext.game.room;
  for (const { id, wall, typeId, className, name, state } of [...(room?.furni ?? []), ...(room?.wallItems ?? [])]) {
    if (id >= BUILDERS_CLUB || !sellable(wall ? session()?.getWallItemData?.(typeId) : session()?.getFloorItemData?.(typeId))) continue;
    const extra = className === "poster" && state != null ? String(state) : "";
    const item = { category: wall ? WALL : FLOOR, typeId, ...(extra && { extra }), name: extra ? `${name || "Poster"} ${extra}` : name || className, className };
    const kind = kinds.get(keyOf(item)) ?? kinds.set(keyOf(item), { ...item, count: 0 }).get(keyOf(item));
    kind.count++;
  }
  return [...kinds.values()];
};

ext.parts = { ...ext.parts, live, keyOf, known, lookup, isAsked, line, worthOf, search, inRoom, FLOOR, WALL };
