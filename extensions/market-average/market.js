const ext = oc.extension();
const { xml, INK, View, live, keyOf, known, lookup, isAsked, worthOf, search, inRoom, FLOOR, watched, job, askRoom, stopRoom, watch, unwatch, money, MOST } = ext.parts;
const { background, container, heading, card, about, field, action, table, line, CARD } = xml;
const FRAME = [130, 106];
const LIST = CARD + 40;
const SETTLE = 250;
const OPENING = 8000;
const BAR = "ff418db0";

const state = ext.state({ find: "", item: null, room: "", wish: "" });
const same = (a, b) => Boolean(a && b) && keyOf(a) === keyOf(b);
const many = (count, word) => `${money(count)} ${word}${count === 1 ? "" : "s"}`;
const since = (at) => {
  if (!at) return "Not yet";
  const minutes = Math.floor((Date.now() - at) / 60_000);
  return minutes < 1 ? "Just now" : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} d ago`;
};

// The client draws furni itself, now or when its files are there.
const pictures = new Map();
const draw = (item, size) => {
  const { engine } = ext.game;
  const listener = { disposed: false, imageReady: (id, data) => shown(item, size, data?.data ?? data), imageFailed: () => {} };
  const turned = new (oc.class("Vector3d"))(90);
  const result = item.category === FLOOR ? engine.getFurnitureImage(item.typeId, turned, size, listener) : engine.getWallItemImage(item.typeId, turned, size, listener, 0, item.extra ?? null);
  if (result?.data) shown(item, size, result.data);
};
const shown = (item, size, data) => {
  if (!data?.width) return;
  if (size === 64 && (data.width > FRAME[0] || data.height > FRAME[1])) return draw(item, 32);
  pictures.set(keyOf(item), data.clone());
  view.render();
};
// What each picture element shows, gone with its window.
const painted = new WeakMap();
const paint = (name, item) => {
  const frame = view.find(name);
  const key = item ? keyOf(item) : "";
  if (item && !pictures.has(key)) {
    pictures.set(key, null);
    draw(item, 64);
  }
  const picture = pictures.get(key);
  frame.visible = Boolean(picture);
  if (picture && painted.get(frame) !== picture) frame.bitmap = picture.clone();
  painted.set(frame, picture);
};

// Opens the marketplace of the client and looks for the furni there. Buying is up to the player.
const openMarket = async ({ name }) => {
  const { catalog } = ext.game.engine;
  catalog.openCatalogPage("marketplace_offers");
  for (let waited = 0; waited < OPENING; waited += SETTLE) {
    await new Promise((done) => ext.setTimeout(done, SETTLE));
    const page = catalog.marketPlace?._visualization;
    if (!page?.window || page.window.disposed || typeof page.selectSearchCategory != "function") continue;
    page.selectSearchCategory("search_advanced");
    const words = page.window.findChildByName("search_input");
    if (!words) return;
    words.text = name.slice(0, 40);
    return page.doSearch();
  }
};

const pick = (item) => {
  state.item = item;
  ext.setTimeout(() => same(state.item, item) && lookup(item).then(() => view.render()), known(item) ? 0 : SETTLE);
};
const pricesOf = (item) => {
  view.go("search");
  pick(item);
};
const watchIt = (item) => {
  if (!watch(item)) return;
  state.wish = keyOf(item);
  view.go("watch");
};

const chart = (x, y, w, h, name, title) =>
  card(x, y, w, h, `${name}_card`, line(10, 6, w - 20, `${name}_title`, { ink: INK.dark, bold: true }) + container(10, 26, w - 20, h - 48, name) + line(10, h - 21, w - 20, `${name}_text`));
// The bars of each chart, gone with their window.
const bars = new WeakMap();
const drawBars = (name, title, values) => {
  const paper = view.find(name);
  const most = Math.max(1, ...values);
  const step = paper.width / Math.max(1, values.length);
  const drawn = bars.get(paper) ?? bars.set(paper, []).get(paper);
  while (drawn.length < values.length) {
    const bar = ext.ui.build(`<layout name="bar" width="4" height="4"><window>${background(0, 0, 4, 4, BAR)}</window></layout>`);
    paper.addChild(bar);
    drawn.push(bar);
  }
  drawn.forEach((bar, at) => {
    const value = values[at] ?? 0;
    bar.visible = value > 0;
    if (!value) return;
    const height = Math.max(2, Math.round((value / most) * paper.height));
    const left = Math.round(at * step);
    Object.assign(bar, { x: left, y: paper.height - height, width: Math.max(1, Math.round((at + 1) * step) - left - 1), height });
  });
  view.write(`${name}_title`, title);
  view.write(`${name}_text`, values.length ? `${many(values.length, "day")}, most ${money(most)}` : "No history");
};
// A day nothing was sold is not in the answer, and is left open.
const daysOf = (found) => {
  const days = found?.days.slice(-90) ?? [];
  if (!days.length) return [];
  const first = Math.max(days[0].day, days.at(-1).day - 89);
  return Array.from({ length: days.at(-1).day - first + 1 }, (_, at) => days.find(({ day }) => day === first + at) ?? { price: 0, sold: 0 });
};

const priceText = (found) => (found?.averagePrice ? `${money(found.averagePrice)} credits on average` : found?.offerCount ? "Not sold lately" : "Not sold lately, none for sale");
const saleText = (found) => (found.offerCount ? `${money(found.offerCount)} for sale, lowest ${money(found.lowestCurrentPrice)}` : "None for sale");
const pages = {};
pages.search = {
  xml: (w, h) => {
    const low = h < 420 ? 84 : 116;
    const half = Math.floor((w - 8) / 2);
    return about(0, 0, w, "furni") + field(0, CARD + 8, w, "find", "Search") + table(0, LIST, w, h - LIST - low - 8, "found") + chart(0, h - low, half, low, "price") + chart(half + 8, h - low, w - half - 8, low, "sold");
  },
  setUp(view) {
    Object.assign(bars, { price: [], sold: [] });
    view.table("found", [
      ["Furni", (item) => item.name, 0.34],
      ["Kind", (item) => item.className, 0.24],
      ["Average", (item) => (known(item)?.averagePrice ? money(known(item).averagePrice) : ""), 0.14],
      ["For sale", (item) => (known(item) ? money(known(item).offerCount) : ""), 0.14],
      ["Lowest", (item) => (known(item)?.offerCount ? money(known(item).lowestCurrentPrice) : ""), 0.14],
    ], keyOf, pick);
    view.typed("find", (words) => (state.find = words));
  },
  draw(view) {
    const { item } = state;
    const found = known(item);
    if (state.find !== this.find) [this.find, this.rows] = [state.find, search(state.find)];
    view.tables.found.show(this.rows, item);
    view.card("furni", !item ? { title: "No furni picked" } : {
      title: item.name,
      from: item.extra ? `${item.className} ${item.extra}` : item.className,
      status: found ? priceText(found) : isAsked(item) ? "Asking" : "No price",
      tone: found?.averagePrice ? INK.green : INK.grey,
      counts: found ? saleText(found) : "",
      line: found ? since(found.time) : "",
      buttons: [["Marketplace", () => openMarket(item)], watched.find((one) => same(one, item)) ? ["Watched", () => watchIt(item)] : ["Watch", () => watchIt(item)], !found && !isAsked(item) && ["Ask again", () => pick(item)]].filter(Boolean),
    });
    paint("furni_picture", item);
    const days = daysOf(found);
    drawBars("price", "Price by day", days.map(({ price }) => price));
    drawBars("sold", "Sold by day", days.map(({ sold }) => sold));
  },
};

pages.room = {
  xml: (w, h) => about(0, 0, w, "room", "none") + table(0, CARD + 8, w, h - CARD - 8, "kinds"),
  setUp(view) {
    view.table("kinds", [
      ["Furni", (item) => item.name, 0.44],
      ["In the room", (item) => money(item.count), 0.18],
      ["Each", (item) => (known(item) ? money(worthOf(known(item))) : ""), 0.17],
      ["Together", (item) => (known(item) ? money(worthOf(known(item)) * item.count) : ""), 0.21],
    ], keyOf, (item) => (state.room = keyOf(item)));
  },
  draw(view) {
    const worth = (item) => worthOf(known(item)) * item.count;
    const kinds = inRoom().sort((a, b) => worth(b) - worth(a) || b.count - a.count || a.name.localeCompare(b.name));
    const picked = kinds.find((item) => keyOf(item) === state.room);
    const asked = kinds.filter(known).length;
    const { busy, note, done, total } = job;
    view.tables.kinds.show(kinds, picked);
    if (!kinds.length) return view.card("room", { title: "This room", status: ext.game.room ? "Nothing here can be sold" : "Not in a room", tone: INK.grey });
    view.card("room", {
      title: `${money(kinds.reduce((sum, item) => sum + worth(item), 0))} credits`,
      from: `${money(kinds.reduce((sum, item) => sum + item.count, 0))} furni that can be sold, ${many(kinds.length, "kind")}`,
      status: busy ? `Asking ${done + 1} of ${total}` : note || (asked === kinds.length ? "All prices known" : asked ? `${money(kinds.length - asked)} without a price` : "No prices yet"),
      tone: note && !busy ? INK.red : busy || asked === kinds.length ? INK.green : INK.amber,
      counts: picked?.name ?? "",
      line: picked && known(picked) ? `${priceText(known(picked))}, ${saleText(known(picked)).toLowerCase()}` : "",
      buttons: [busy ? ["Stop", stopRoom] : asked < kinds.length && ["Ask prices", askRoom], picked && ["Prices", () => pricesOf(picked)], picked && ["Watch", () => watchIt(picked)]].filter(Boolean),
    });
  },
};

pages.watch = {
  xml: (w, h) => about(0, 0, w, "watch") + heading(4, CARD + 11, "Your price", "wish_label") + field(80, CARD + 8, 100, "wish", "Credits") + table(0, LIST, w, h - LIST, "wishes"),
  setUp(view) {
    this.filled = "";
    view.table("wishes", [
      ["Furni", (item) => item.name, 0.28],
      ["Kind", (item) => item.className, 0.22],
      ["Your price", (item) => (item.price ? money(item.price) : ""), 0.17],
      ["Lowest", (item) => (item.lowest ? money(item.lowest) : item.at ? "None" : ""), 0.14],
      ["Asked", (item) => since(item.at), 0.19],
    ], keyOf, (item) => (state.wish = keyOf(item)));
    view.typed("wish", (words) => {
      const price = Number(words);
      if (words.trim() && Number.isInteger(price) && price >= 0) watched.update((item) => keyOf(item) === this.filled, { price });
    });
  },
  draw(view) {
    const item = watched.find((one) => keyOf(one) === state.wish) ?? watched.toArray()[0];
    const key = item ? keyOf(item) : "";
    view.tables.wishes.show(watched.toArray(), item);
    view.show("wish_label", Boolean(item));
    view.find("wish").parent.visible = Boolean(item);
    if (this.filled !== key) {
      this.filled = key;
      view.fill("wish", item?.price ? String(item.price) : "");
    }
    paint("watch_picture", item);
    const frame = view.find("watch_picture").visible;
    const cheap = item?.lowest && item.lowest <= item.price;
    view.card("watch", !item ? { title: "Nothing watched" } : {
      title: item.name,
      from: item.className,
      status: !item.price ? "No price set" : cheap ? "For sale for your price" : "Watching",
      tone: cheap ? INK.green : item.price ? INK.grey : INK.amber,
      counts: item.lowest ? `${money(item.count)} for sale, lowest ${money(item.lowest)}` : item.at ? "None for sale" : "",
      line: item.at ? since(item.at) : "",
      buttons: [["Marketplace", () => openMarket(item)], ["Prices", () => pricesOf(item)], ["Remove", () => unwatch(item)]],
    });
    view.find("watch_picture").visible = frame;
  },
};

const view = new View({
  id: "market_average",
  title: "Market average",
  sections: [["search", "Search"], ["room", "This room"], ["watch", "Watch"]],
  pages,
  head: (page) => ({
    search: ["Search", state.find.trim() ? `${many(pages.search.rows?.length ?? 0, "result")}${pages.search.rows?.length === 200 ? " or more" : ""}` : ""],
    room: ["This room", job.busy ? "Asking" : ""],
    watch: ["Watch", `${watched.length} of ${MOST} furni`],
  })[page],
  watch: [state, live, watched, job],
  command: ":market",
  menu: "Market average",
});
ext.game.watch(() => view.state.page === "room" && view.render());
ext.setInterval(() => view.render(), 30_000);
ext.parts = { ...ext.parts, view, state, openMarket, pick };
