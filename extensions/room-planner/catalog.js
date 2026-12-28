const ext = oc.extension();
const { ask, furni, wallFurni } = ext.parts;
const MODE = "NORMAL";
const NEVER = /^(poster$|post_it|nft_)/;
const MOST = 200;

// Every furni there is, to search in.
let all = [];
const allFurni = () => {
  const data = ext.game.engine?.sessionDataManager;
  if (all.length || !data) return all;
  const read = (list, wall) => (list ?? []).filter((each) => each.localizedName && !NEVER.test(each.className)).map((each) => ({ key: `${wall ? "w" : "f"} ${each.fullName}`, name: each.fullName, title: each.localizedName, typeId: each.id, wall }));
  all = [...read(data.getAllFloorItemDatas?.(), false), ...read(data.getAllWallItemDatas?.(), true)].sort((a, b) => a.title.localeCompare(b.title));
  return all;
};
const search = (words) => {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return [];
  const rank = ({ title, name }) => (title.toLowerCase() === wanted ? 0 : title.toLowerCase().startsWith(wanted) ? 1 : title.toLowerCase().includes(wanted) ? 2 : name.toLowerCase().includes(wanted) ? 3 : 4);
  return allFurni().map((item) => [rank(item), item]).filter(([at]) => at < 4).sort(([a], [b]) => a - b).slice(0, MOST).map(([, item]) => item);
};

// Prices are read from the catalog: the index says which page sells a furni, the page says for what.
const prices = ext.state({ read: 0 });
const found = new Map();
const pages = new Map();
let index = null;
const forget = () => {
  index = null;
  pages.clear();
  found.clear();
  prices.read++;
};
ext.packets.intercept("in", "CatalogPublished", forget);

const block = (message) => {
  message.block();
  return true;
};
async function readIndex() {
  if (index) return index;
  const { values } = await ask("open", "GetCatalogIndex", [MODE], "CatalogIndex", { where: (message) => message.values.catalogType === MODE && block(message) });
  const offers = new Map();
  const walk = (node) => {
    if (node.visible && node.pageId > 0) for (const id of node.offerIds) if (!offers.has(id)) offers.set(id, node.pageId);
    node.children?.forEach(walk);
  };
  walk(values.root);
  return (index = offers);
}
async function readPage(pageId, offerId) {
  if (!pages.has(pageId)) {
    const { values } = await ask("open", "GetCatalogPage", [pageId, offerId, MODE], "CatalogPage", { where: (message) => message.values.pageId === pageId && block(message), tries: 2 });
    pages.set(pageId, values.offers ?? []);
  }
  return pages.get(pageId);
}

const keyOf = ({ name, wall }) => `${wall ? "w" : "f"} ${name}`;
const offerOf = (item) => found.get(keyOf(item));
// { pageId, offerId, count, cost }, or null when the catalog does not sell it.
async function askOffer(item) {
  const data = (item.wall ? wallFurni : furni)(item.name);
  const offerId = data?.purchaseOfferId;
  const pageId = offerId > 0 ? (await readIndex()).get(offerId) : undefined;
  let offer = null;
  if (pageId !== undefined) {
    const sold = (await readPage(pageId, offerId)).find((each) => each.offerId === offerId && !each.isRent);
    const [product, more] = sold?.products ?? [];
    if (product && !more && product.furniClassId === data.id && product.productType === (item.wall ? "i" : "s")) {
      const { priceInCredits: credits, priceInActivityPoints: points, activityPointType: type, priceInSilver: silver } = sold;
      offer = { pageId, offerId, count: product.productCount || 1, cost: { credits, silver, points: points ? { [type]: points } : {} } };
    }
  }
  found.set(keyOf(item), offer);
  prices.read++;
  return offer;
}
// One at a time. `fresh` asks again, for right before buying.
let queue = Promise.resolve();
const askPrices = (items, fresh = false) => {
  if (fresh) forget();
  queue = queue.then(async () => {
    for (const item of items) if (offerOf(item) === undefined) await askOffer(item);
  });
  const done = queue;
  queue = queue.catch(() => {});
  return done;
};

ext.parts = { ...ext.parts, search, prices, offerOf, askPrices };
