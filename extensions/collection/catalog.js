const ext = oc.extension();
const { ask, furni, wallFurni } = ext.parts;
const MODE = "NORMAL";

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

ext.parts = { ...ext.parts, prices, offerOf, askPrices };
