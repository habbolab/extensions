const ext = oc.extension();
const { xml, INK, View, paint, costText, stock, job, wishes, prices, sets, load, owned, wished, wish, readStock, wantStock, askCosts, stopAsking, haveOf, ordered, billOf } = ext.parts;
const { about, field, menu, table, CARD } = xml;
const SEARCH = CARD + 8;
const LIST = CARD + 40;
const MENU = 150;

const state = ext.state({ find: "", kind: "lines", set: "", item: "", inside: "", show: "all", wished: "" });
const count = (number) => number.toLocaleString("en");
const setOf = (id) => [...(sets.lines ?? []), ...(sets.colours ?? [])].find((set) => set.id === id);
const matching = (list, words) => {
  const wanted = words.trim().toLowerCase();
  return wanted ? list.filter((each) => each.title.toLowerCase().includes(wanted)) : list;
};
const billText = (bill) => {
  if (!bill.missing) return "Complete";
  if (bill.priced) return `${costText(bill.cost)}${bill.unknown ? " so far" : ""}`;
  return bill.unknown ? "Not asked" : "Not for sale";
};
const restText = (bill) => [bill.priced && bill.unsold && `${count(bill.unsold)} not for sale`, bill.priced && bill.unknown && `${count(bill.unknown)} not asked`].filter(Boolean).join(", ");
const priceText = (price) => (price === undefined ? "" : price ? `${costText(price.cost)}${price.count > 1 ? ` for ${price.count}` : ""}` : "Not sold");

const readButton = () => !stock.busy && ["Read again", readStock];
const askButton = (items, bill) => (job.busy ? ["Stop", stopAsking] : bill.unknown > 0 && ["Ask prices", () => askCosts(items)]);
const progress = () => (job.busy ? `Asking ${count(job.done + 1)} of ${count(job.total)}` : job.note);
const ready = () => (!load().length ? "Not in the hotel yet" : stock.failed ? "Inventory not read" : stock.busy ? "Reading your inventory" : "");

const pages = {};
pages.sets = {
  xml: (w, h) => about(0, 0, w, "line") + field(0, SEARCH, w - MENU - 8, "find", "Search") + menu(w - MENU, SEARCH, MENU, "kind") + table(0, LIST, w, h - LIST, "sets"),
  setUp(view) {
    const have = (set) => `${count(haveOf(set.items, this.owned))} of ${count(set.items.length)}`;
    view.table("sets", [
      ["Set", (set) => set.title, 0.46],
      ["Have", have, 0.18],
      ["To complete", (set) => ((bill) => (bill.missing && !bill.priced ? "" : billText(bill)))(billOf(set.items, this.owned, prices)), 0.36],
    ], (set) => set.id, (set) => (state.set = set.id));
    view.menu("kind", [["lines", "Furni lines"], ["colours", "Colours"]], state.ref("kind"));
    view.typed("find", (words) => (state.find = words));
  },
  draw(view) {
    this.owned = owned();
    const all = sets[state.kind] ?? [];
    const rows = matching(ordered(all, this.owned), state.find);
    const set = rows.find((each) => each.id === state.set) ?? rows[0];
    view.tables.sets.show(rows, set);
    if (!set) {
      view.card("line", { title: all.length ? "Nothing found" : "No sets", status: ready(), tone: INK.grey });
      return paint(view, "line_picture", null);
    }
    const bill = billOf(set.items, this.owned, prices);
    view.card("line", {
      title: set.title,
      from: state.kind === "lines" ? "Furni line" : "Colours",
      status: ready() || `You have ${count(set.items.length - bill.missing)} of ${count(set.items.length)}`,
      tone: bill.missing ? INK.amber : INK.green,
      counts: bill.missing ? `To complete: ${billText(bill)}` : "Complete",
      line: progress() || restText(bill),
      buttons: [
        ["Open", () => (Object.assign(state, { set: set.id, item: "", show: "all" }), view.go("set"))],
        askButton(set.items, bill),
        readButton(),
      ].filter(Boolean),
    });
    paint(view, "line_picture", set.items.find((item) => this.owned.has(item.key)) ?? set.items[0]);
  },
};

// What a card says of one furni.
const furniCard = (view, name, item, have, buttons, note = wishes.find((key) => key === item.key) ? "On your wishlist" : "") => {
  const price = prices.get(item.key);
  view.card(name, {
    title: item.title,
    from: item.wall ? "Wall item" : "Floor item",
    status: have.has(item.key) ? "You have it" : "Missing",
    tone: have.has(item.key) ? INK.green : INK.amber,
    counts: price === undefined ? "" : price ? `${priceText(price)}, ${price.from.toLowerCase()}` : "Not sold",
    line: progress() || note,
    buttons,
  });
  paint(view, `${name}_picture`, item);
};
const wishButton = (item) => [wishes.find((key) => key === item.key) ? "Remove wish" : "Wish", () => wish(item)];

pages.set = {
  xml: (w, h) => about(0, 0, w, "item") + field(0, SEARCH, w - MENU - 8, "inside", "Search") + menu(w - MENU, SEARCH, MENU, "show") + table(0, LIST, w, h - LIST, "items"),
  setUp(view) {
    view.table("items", [
      ["Furni", (item) => item.title, 0.44],
      ["Have", (item) => (this.owned.has(item.key) ? "Yes" : ""), 0.12],
      ["Price", (item) => priceText(prices.get(item.key)), 0.3],
      ["Wish", (item) => (wishes.find((key) => key === item.key) ? "Yes" : ""), 0.14],
    ], (item) => item.key, (item) => (state.item = item.key));
    view.menu("show", [["all", "All"], ["missing", "Missing"], ["have", "You have"]], state.ref("show"));
    view.typed("inside", (words) => (state.inside = words));
  },
  draw(view) {
    const set = setOf(state.set);
    if (!set) return view.go("sets");
    this.owned = owned();
    const rows = matching(set.items, state.inside).filter((item) => state.show === "all" || (state.show === "have") === this.owned.has(item.key));
    const item = rows.find((each) => each.key === state.item) ?? rows[0];
    view.tables.items.show(rows, item);
    const bill = billOf(set.items, this.owned, prices);
    const back = ["Back", () => view.go("sets")];
    if (!item) {
      view.card("item", { title: set.title, status: "Nothing to show", tone: INK.grey, buttons: [back] });
      return paint(view, "item_picture", null);
    }
    furniCard(view, "item", item, this.owned, [askButton(set.items, bill), wishButton(item), back].filter(Boolean));
  },
};

pages.wishlist = {
  xml: (w, h) => about(0, 0, w, "want") + table(0, SEARCH, w, h - SEARCH, "wishes"),
  setUp(view) {
    view.table("wishes", [
      ["Furni", (item) => item.title, 0.5],
      ["Have", (item) => (this.owned.has(item.key) ? "Yes" : ""), 0.12],
      ["Price", (item) => priceText(prices.get(item.key)), 0.24],
      ["From", (item) => prices.get(item.key)?.from ?? "", 0.14],
    ], (item) => item.key, (item) => (state.wished = item.key));
  },
  draw(view) {
    this.owned = owned();
    const rows = wished();
    const item = rows.find((each) => each.key === state.wished) ?? rows[0];
    view.tables.wishes.show(rows, item);
    if (!item) {
      view.card("want", { title: "No wishes", status: ready(), tone: INK.grey });
      return paint(view, "want_picture", null);
    }
    const bill = billOf(rows, this.owned, prices);
    furniCard(view, "want", item, this.owned, [askButton(rows, bill), ["Remove", () => wish(item)]].filter(Boolean), bill.missing ? `Wishlist: ${billText(bill)}` : "You have them all");
  },
};

ext.parts = { ...ext.parts, pages, state, setOf, billText, count };
