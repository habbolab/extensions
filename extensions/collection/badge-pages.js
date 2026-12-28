const ext = oc.extension();
const { xml, INK, View, pages, badges, readBadges, wantBadges, wantStock, setOf, owned, prices, billOf, billText, stock, job, wishes, count, sets, load } = ext.parts;
const { about, field, table, CARD } = xml;
const SEARCH = CARD + 8;
const LIST = CARD + 40;
const LOADING = 400;

const state = ext.state({ find: "", set: "", level: 0 });
const texts = () => ext.ui.windowManager?.localization;
const codeOf = (set, level) => `ACH_${set.code}${level}`;
const nameOf = (code) => {
  const name = texts()?.getBadgeName?.(code);
  return name && !name.startsWith("badge_name_") ? name : code;
};
const titleOf = (set) => {
  const code = codeOf(set, Math.max(1, set.have));
  const name = nameOf(code);
  return name === code ? set.code.replace(/([a-z])([A-Z])/g, "$1 $2") : name.replace(/\s+[IVXL]+$/, "");
};
const categoryOf = (set) => texts()?.getLocalization?.(`quests.${set.category}.name`, "") || set.category.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());

// The client fetches a badge when it is first asked for.
let waiting = null;
const paint = (view, name, code) => {
  const data = ext.game.engine?.sessionDataManager;
  const ready = Boolean(code && data?.getBadgeImageAssetName(code));
  view.find(name).visible = ready;
  if (code && !ready) {
    waiting ??= ext.setTimeout(() => {
      waiting = null;
      view.render();
    }, LOADING);
  }
  if (!ready || view.pictures.get(name) === code) return;
  view.pictures.set(name, code);
  view.find(name).bitmap = data.getBadgeImage(code).clone();
};

const listed = () => (badges.sets ?? []).map((set) => ({ ...set, title: titleOf(set), kind: categoryOf(set) }));
const status = (set) => `You have ${set.have} of ${set.of}`;
const tone = (set) => (set.have === set.of ? INK.green : INK.amber);
const none = (view, name) => {
  view.card(name, { title: badges.busy ? "Reading your badges" : "Badges not read", buttons: badges.busy ? [] : [["Read", readBadges]] });
  paint(view, `${name}_picture`, "");
};

pages.badges = {
  xml: (w, h) => about(0, 0, w, "badge") + field(0, SEARCH, w, "badge_find", "Search") + table(0, LIST, w, h - LIST, "badge_sets"),
  setUp(view) {
    view.table("badge_sets", [
      ["Set", (set) => set.title, 0.48],
      ["Kind", (set) => set.kind, 0.34],
      ["Have", (set) => `${set.have} of ${set.of}`, 0.18],
    ], (set) => set.code, (set) => (state.set = set.code));
    view.typed("badge_find", (words) => (state.find = words));
  },
  draw(view) {
    const wanted = state.find.trim().toLowerCase();
    const rank = (set) => (set.have === set.of ? 1 : set.have ? 0 : 2);
    const rows = listed().filter((set) => `${set.title} ${set.kind}`.toLowerCase().includes(wanted)).sort((a, b) => rank(a) - rank(b) || b.have / b.of - a.have / a.of || a.title.localeCompare(b.title));
    const set = rows.find((each) => each.code === state.set) ?? rows[0];
    view.tables.badge_sets.show(rows, set);
    if (!badges.sets) return none(view, "badge");
    if (!set) {
      view.card("badge", { title: "Nothing found" });
      return paint(view, "badge_picture", "");
    }
    const next = Math.min(set.of, set.have + 1);
    view.card("badge", {
      title: set.title,
      from: set.kind,
      status: status(set),
      tone: tone(set),
      counts: set.have === set.of ? "Complete" : `Next: ${nameOf(codeOf(set, next))}`,
      buttons: [["Open", () => (Object.assign(state, { set: set.code, level: next }), view.go("badge"))], !badges.busy && ["Read again", readBadges]].filter(Boolean),
    });
    paint(view, "badge_picture", codeOf(set, next));
  },
};

const openTitle = () => listed().find((set) => set.code === state.set)?.title ?? "";

pages.badge = {
  xml: (w, h) => about(0, 0, w, "step") + table(0, SEARCH, w, h - SEARCH, "steps"),
  setUp(view) {
    view.table("steps", [
      ["Level", (step) => step.level, 0.12],
      ["Badge", (step) => step.name, 0.7],
      ["Have", (step) => (step.has ? "Yes" : ""), 0.18],
    ], (step) => step.level, (step) => (state.level = step.level));
  },
  draw(view) {
    const set = listed().find((each) => each.code === state.set);
    if (!set) return view.go("badges");
    const steps = Array.from({ length: set.of }, (_, at) => ({ level: at + 1, code: codeOf(set, at + 1), name: nameOf(codeOf(set, at + 1)), has: at < set.have }));
    const step = steps.find((each) => each.level === state.level) ?? steps[0];
    view.tables.steps.show(steps, step);
    view.card("step", {
      title: step.name,
      from: `${set.title}, level ${step.level}`,
      status: step.has ? "You have it" : "Missing",
      tone: step.has ? INK.green : INK.amber,
      counts: status(set),
      buttons: [["Back", () => view.go("badges")]],
    });
    paint(view, "step_picture", step.code);
  },
};

const since = (at) => {
  if (!at) return "Not read yet";
  const minutes = Math.floor((Date.now() - at) / 60_000);
  return minutes < 1 ? "Read just now" : minutes < 60 ? `Read ${minutes} min ago` : minutes < 1440 ? `Read ${Math.floor(minutes / 60)} h ago` : `Read ${Math.floor(minutes / 1440)} d ago`;
};

const setHead = () => {
  const set = setOf(ext.parts.state.set);
  if (!set) return ["Sets", ""];
  const bill = billOf(set.items, owned(), prices);
  return [set.title, `You have ${count(set.items.length - bill.missing)} of ${count(set.items.length)}${bill.priced ? `, to complete: ${billText(bill)}` : ""}`];
};

const view = new View({
  id: "collection",
  title: "Collection book",
  sections: [["sets", "Sets"], ["wishlist", "Wishlist"], ["badges", "Badges"]],
  pages,
  head: (page) => ({
    sets: ["Sets", `${count((sets.lines ?? []).length)} furni lines`],
    set: setHead(),
    wishlist: ["Wishlist", `${count(wishes.length)} furni`],
    badges: ["Badges", badges.sets ? `${count(badges.sets.filter((set) => set.have === set.of).length)} of ${count(badges.sets.length)} sets complete` : ""],
    badge: ["Badges", openTitle()],
  })[page],
  foot: () => ["Inventory", stock.busy ? "Reading" : since(stock.at)],
  watch: [ext.parts.state, state, stock, job, wishes, badges, ext.game],
  command: ":collection",
  menu: "Collection book",
  onOpen: () => {
    load();
    wantStock();
  },
});
view.redraw = () => view.render();
const draw = view.draw.bind(view);
view.draw = () => {
  load();
  wantStock();
  if (view.state.section === "badges") wantBadges();
  draw();
};
ext.setInterval(() => view.render(), 30_000);
ext.parts = { ...ext.parts, view };
