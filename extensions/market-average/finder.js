const ext = oc.extension();
const { keyOf, FLOOR, WALL } = ext.parts;
const BUILDERS_CLUB = 2147418112;

const line = (found) => {
  if (!found) return "";
  if (!found.offerCount && !found.averagePrice) return "Marketplace: not sold lately";
  const offers = `${found.offerCount} for sale${found.lowestCurrentPrice ? `, lowest ${found.lowestCurrentPrice}` : ""}`;
  return found.averagePrice ? `Marketplace: ${found.averagePrice} on average\n${offers}` : `Marketplace: ${offers}`;
};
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

ext.parts = { ...ext.parts, line, search, inRoom };
