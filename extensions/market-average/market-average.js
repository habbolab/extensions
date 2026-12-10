const ext = oc.extension();
const KEEP = 15 * 60 * 1000;
const stats = new Map();
const waiting = new Map();
const asked = new Map();
let shown = null;
let stand = null;

const { node, variable } = ext.ui.xml;
const SPACER = node("container", { width: 170, height: 1, params: 16, style: 0, name: "market_spacer", background: "true" });
const TEXT = node("text", { width: 170, height: 13, params: 16, style: 0, name: "market_text" }, "",
  variable("antialias_type", "advanced", "String") + variable("auto_size", "left", "String") + variable("text_color", "0xffffff", "hex") + variable("word_wrap", "true", "Boolean"));

const keyOf = (category, typeId) => `${category}:${typeId}`;
const line = (found) => {
  if (!found) return "";
  if (!found.offerCount && !found.averagePrice) return "Marketplace: not sold lately";
  const offers = `${found.offerCount} for sale${found.lowestCurrentPrice ? `, lowest ${found.lowestCurrentPrice}` : ""}`;
  return found.averagePrice ? `Marketplace: ${found.averagePrice} on average\n${offers}` : `Marketplace: ${offers}`;
};

ext.packets.intercept("in", "MarketplaceItemStats", (message) => {
  const key = keyOf(message.values.furniCategoryId, message.values.furniTypeId);
  if (!waiting.has(key)) return;
  message.block();
  const { averagePrice, offerCount, lowestCurrentPrice } = message.values;
  stats.set(key, { averagePrice, offerCount, lowestCurrentPrice, time: Date.now() });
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

const show = (view, text) => {
  const list = view._infostandElementList;
  if (!list) return;
  stand = view;
  let [spacer, field] = [list.getListItemByName("market_spacer"), list.getListItemByName("market_text")];
  if (!field) {
    if (!text) return;
    [spacer, field] = [ext.ui.build(SPACER), ext.ui.build(TEXT)];
    const at = list.getListItemIndex(view._border?.findChildByName("furni_details_spacer"));
    list.addListItemAt(field, at >= 0 ? at : list.numListItems);
    list.addListItemAt(spacer, at >= 0 ? at : list.numListItems - 1);
  }
  spacer.color = view._border?.findChildByName("owner_spacer")?.color ?? 4281545523;
  spacer.visible = field.visible = Boolean(text);
  field.text = text;
  field.height = text ? field.textHeight + 5 : 0;
  view.updateWindow();
};

ext.own(() => {
  const list = stand?._infostandElementList;
  for (const name of ["market_text", "market_spacer"]) {
    const item = list?.getListItemByName(name);
    if (item) list.removeListItem(item)?.dispose?.();
  }
  stand?.updateWindow();
});

ext.wrap("InfoStandFurniView", "update", function (next, data, ...args) {
  const result = next(data, ...args);
  shown = data;
  show(this, "");
  if (data?.tradeable && data.classId > 0 && !data.isNft) {
    const view = this;
    lookup(data.isWallItem ? 2 : 1, data.classId).then((found) => {
      if (shown === data && found) show(view, line(found));
    });
  }
  return result;
});
