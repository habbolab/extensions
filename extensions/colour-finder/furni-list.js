const ext = oc.extension();
const { ask, readInventory } = ext.parts;

const NEVER = /^(poster$|post_it|nft_|bc_)/;
// A name the hotel never wrote.
const UNNAMED = /_.* name$/;
const BUILDERS_CLUB = 2147418112;

const itemOf = (data, wall) => ({
  key: `${wall ? "w" : "f"} ${data.id}`, typeId: data.id, wall, name: data.fullName, title: data.localizedName, line: data.furniLine ?? "",
  offerId: data.purchaseOfferId, revision: data.revision,
  // Where its icon is.
  icon: data.className, param: data.hasIndexedColor ? `_${data.colourIndex}` : "", file: `${wall ? "w " : ""}${data.fullName}`,
});

let all = [];
let byKey = new Map();
const everyFurni = () => {
  const data = ext.game.engine?.sessionDataManager;
  if (all.length || !data) return all;
  const read = (list, wall) => (list ?? []).filter((each) => each.localizedName && !UNNAMED.test(each.localizedName) && !NEVER.test(each.className)).map((each) => itemOf(each, wall));
  all = [...read(data.getAllFloorItemDatas?.(), false), ...read(data.getAllWallItemDatas?.(), true)];
  byKey = new Map(all.map((item) => [item.key, item]));
  return all;
};
const furniByKey = (key) => (everyFurni(), byKey.get(key) ?? null);

// How many of each you have: the inventory, and your own furni in the room you are in.
const have = ext.state({ read: false, busy: false, version: 0 });
let inventory = new Map();
const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
async function readOwned() {
  if (have.busy) return;
  have.busy = true;
  try {
    const found = await readInventory();
    inventory = new Map();
    for (const { wall, type } of found) count(inventory, `${wall ? "w" : "f"} ${type}`);
    have.read = true;
  } finally {
    have.busy = false;
    have.version++;
  }
}
function ownedCounts() {
  const owned = new Map(inventory);
  const me = ext.game.me?.id;
  const room = ext.game.room;
  if (me > 0) for (const item of [...(room?.furni ?? []), ...(room?.wallItems ?? [])]) if (item.ownerId === me && item.id < BUILDERS_CLUB) count(owned, `${item.wall ? "w" : "f"} ${item.typeId}`);
  return owned;
}

// The offers the catalog shows now, or null until it was read.
const shop = ext.state({ busy: false, version: 0 });
let offers = null;
ext.packets.intercept("in", "CatalogPublished", () => {
  offers = null;
  shop.version++;
});
async function readCatalog() {
  if (offers || shop.busy) return;
  shop.busy = true;
  try {
    const { values } = await ask("open", "GetCatalogIndex", ["NORMAL"], "CatalogIndex", {
      where: (message) => message.values.catalogType === "NORMAL" && (message.block(), true),
    });
    const found = new Set();
    const walk = (node) => {
      if (node.visible && node.pageId > 0) for (const id of node.offerIds) found.add(id);
      node.children?.forEach(walk);
    };
    walk(values.root);
    offers = found;
  } finally {
    shop.busy = false;
    shop.version++;
  }
}
const sold = (item) => (offers ? item.offerId > 0 && offers.has(item.offerId) : null);

const SHOWN = [["all", "All furni"], ["owned", "You have"], ["shop", "In the catalog"]];
const PLACES = [["all", "Floor and wall"], ["floor", "Floor"], ["wall", "Wall"]];
const filtered = (items, shown, place) => {
  const owned = shown === "owned" ? ownedCounts() : null;
  return items.filter((item) => (place === "all" || (place === "wall") === item.wall) && (!owned || owned.has(item.key)) && (shown !== "shop" || sold(item)));
};
// Reads what a filter needs, once.
const need = (shown) => {
  if (shown === "owned" && !have.read && !have.busy && ext.game.me?.id > 0) readOwned().catch((error) => ext.ui.toast(error.message));
  if (shown === "shop" && !offers && !shop.busy && ext.game.me?.id > 0) readCatalog().catch(() => ext.ui.toast("The catalog does not answer"));
};

const searched = (items, words) => {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return items;
  const rank = ({ title, name }) => (title.toLowerCase() === wanted ? 0 : title.toLowerCase().startsWith(wanted) ? 1 : title.toLowerCase().includes(wanted) ? 2 : name.toLowerCase().includes(wanted) ? 3 : 4);
  return items.map((item) => [rank(item), item]).filter(([at]) => at < 4).sort(([a], [b]) => a - b).map(([, item]) => item);
};

ext.parts = { ...ext.parts, everyFurni, furniByKey, have, shop, ownedCounts, sold, filtered, need, searched, SHOWN, PLACES };
