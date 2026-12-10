const ext = oc.extension();
const MODE = "NORMAL";
const MAX_PAGES = 8;
const READ_EVERY = 900;
const hotel = () => String(oc.session?.server ?? "hotel");
const pause = (ms) => new Promise((done) => ext.setTimeout(done, ms));
const state = ext.state({ reports: ext.storage.get("history", []), shown: 0, busy: "" });
const FORMAT = 2;
const asking = new Set();
const playerWants = new Set();
let ownRequest = null;
let indexWanted = false;

const flatten = (node, parent = 0, out = new Map()) => {
  if (node.pageId > 0) out.set(node.pageId, { caption: node.localization || node.pageName, visible: Boolean(node.visible), parent, offers: [...node.offerIds].sort((a, b) => a - b) });
  for (const child of node.children ?? []) flatten(child, node.pageId > 0 ? node.pageId : parent, out);
  return out;
};
const pathOf = (pages, id) => {
  const names = [];
  for (let at = pages.get(id)?.parent; at && names.length < 32; at = pages.get(at)?.parent) names.unshift(pages.get(at)?.caption ?? "");
  return names.filter(Boolean).join(" / ");
};

const packOffers = (ids) => ids.map((id, at) => (id - (ids[at - 1] ?? 0)).toString(36)).join(",");
const unpackOffers = (text) => {
  let last = 0;
  return text ? text.split(",").map((step) => (last += parseInt(step, 36))) : [];
};
const pack = (pages) => [...pages].map(([id, page]) => [id, page.caption, page.visible ? 1 : 0, page.parent, packOffers(page.offers)]);
const unpack = (rows) => new Map(rows.map(([id, caption, visible, parent, offers]) => [id, { caption, visible: visible === 1, parent, offers: unpackOffers(offers) }]));

const POINTS = { 0: "duckets", 5: "diamonds" };
const furniName = (offer) => {
  const product = offer.products?.[0];
  const data = ext.game.engine?.sessionDataManager;
  const item = !product || !data ? null : product.productType === "i" ? data.getWallItemData?.(product.furniClassId) : product.productType === "s" ? data.getFloorItemData?.(product.furniClassId) : null;
  return item?.localizedName || offer.localizationId;
};
const price = (offer) => [offer.priceInCredits && `${offer.priceInCredits} credits`, offer.priceInActivityPoints && `${offer.priceInActivityPoints} ${POINTS[offer.activityPointType] ?? "points"}`].filter(Boolean).join(" + ") || "free";

const fetchPage = async (pageId) => {
  asking.add(pageId);
  try {
    const reply = ext.packets.waitFor("in", "CatalogPage", { timeout: 8000, where: (message) => message.values.pageId === pageId });
    ownRequest = pageId;
    try {
      ext.packets.send("GetCatalogPage", pageId, -1, MODE);
    } finally {
      ownRequest = null;
    }
    return (await reply).values;
  } finally {
    ext.setTimeout(() => asking.delete(pageId), 500);
  }
};

const compare = async (before, after) => {
  const changes = [];
  for (const [id, page] of after) {
    const old = before.get(id);
    if (!old) {
      changes.push({ kind: "New page", page: page.caption, detail: pathOf(after, id), id });
      continue;
    }
    if (old.caption !== page.caption) changes.push({ kind: "Renamed", page: page.caption, detail: `was ${old.caption}`, id });
    if (old.visible !== page.visible) changes.push({ kind: page.visible ? "Shown" : "Hidden", page: page.caption, detail: pathOf(after, id), id });
    const added = page.offers.filter((offer) => !old.offers.includes(offer));
    const removed = old.offers.filter((offer) => !page.offers.includes(offer));
    if (added.length) changes.push({ kind: "New offers", page: page.caption, detail: `${added.length} new`, id, added });
    if (removed.length) changes.push({ kind: "Removed offers", page: page.caption, detail: `${removed.length} gone`, id });
  }
  for (const [id, page] of before) if (!after.has(id)) changes.push({ kind: "Removed page", page: page.caption, detail: pathOf(before, id), id });
  const detailed = changes.filter((change) => change.added || change.kind === "New page").slice(0, MAX_PAGES);
  for (const change of detailed) {
    state.busy = `Reading ${change.page}`;
    try {
      const page = await fetchPage(change.id);
      const offers = (page.offers ?? []).filter((offer) => !change.added || change.added.includes(offer.offerId));
      change.items = offers.map((offer) => `${furniName(offer)} (${price(offer)})`);
    } catch {}
    await pause(READ_EVERY);
  }
  return changes;
};

const key = () => `catalog:${hotel()}`;
const baseline = () => {
  const saved = ext.storage.get(key(), null);
  return saved?.format === FORMAT && Array.isArray(saved.pages) ? saved : null;
};

const handle = async (root) => {
  const after = flatten(root);
  const saved = baseline();
  ext.storage.set(key(), { format: FORMAT, time: new Date().toISOString(), pages: pack(after) });
  state.busy = "";
  if (!saved) return view.refresh();
  const changes = await compare(unpack(saved.pages), after);
  state.busy = "";
  if (!changes.length || changes.length > after.size / 2) return view.refresh();
  const report = { time: new Date().toISOString(), hotel: hotel(), changes };
  state.reports = [report, ...state.reports].slice(0, 20);
  ext.storage.set("history", state.reports);
  state.shown = 0;
  const pages = changes.filter((change) => change.kind === "New page").length;
  const offers = changes.reduce((sum, change) => sum + (change.added?.length ?? 0), 0);
  ext.ui.toast(`The catalog changed: ${pages} new pages, ${offers} new offers, ${changes.length} changes in all. :catalog`);
  view.refresh();
};

const check = () => {
  indexWanted = true;
  state.busy = "Asking for the catalog";
  ext.packets.send("GetCatalogIndex", MODE);
  ext.setTimeout(() => {
    if (!indexWanted) return;
    indexWanted = false;
    state.busy = "The hotel did not answer. Try again in a moment.";
  }, 15000);
};

ext.packets.intercept("out", "GetCatalogPage", (message) => {
  const pageId = message.args?.[0];
  if (pageId !== ownRequest) playerWants.add(pageId);
});
ext.packets.intercept("in", "CatalogPage", (message) => {
  const pageId = message.values.pageId;
  if (playerWants.delete(pageId)) return;
  if (asking.has(pageId)) message.block();
});
ext.packets.intercept("in", "CatalogIndex", (message) => {
  if (message.values.catalogType !== MODE || !message.values.root) return;
  const root = message.values.root;
  if (indexWanted) {
    indexWanted = false;
    message.block();
  }
  handle(root).catch((error) => {
    state.busy = "";
    ext.fail(error, "comparing the catalog");
  });
});
ext.packets.intercept("in", "CatalogPublished", () => ext.setTimeout(check, 4000 + Math.random() * 4000));
const first = () => {
  if (!baseline()) check();
};
ext.game.on("login", () => ext.setTimeout(first, 5000));
if (oc.session && ext.game.ready) ext.setTimeout(first, 2000);

const current = () => state.reports[state.shown] ?? null;
const rows = () => (current()?.changes ?? []).flatMap((change) => [change, ...(change.items ?? []).map((item) => ({ kind: "", page: "", detail: item }))]);

const view = ext.ui.window({ title: "Catalog watch", width: 560, watch: state }, (ui) => [
  ui.row(
    ui.select(null, state.ref("shown"), () => state.reports.map((report, at) => [at, `${new Date(report.time).toLocaleString()}, ${report.changes.length} changes`])),
    ui.button("Check now", check, { width: 110 }),
  ),
  ui.text(() => state.busy || (current() ? `${current().changes.length} changes on ${current().hotel}` : baseline() ? `No changes since ${new Date(baseline().time).toLocaleString()}.` : "No catalog saved yet. It is saved after login.")),
  ui.table({
    height: 300,
    columns: [["kind", "Change", 0.24], ["page", "Page", 0.26], ["detail", "Details", 0.5]],
    rows,
    key: (row, at) => `${state.shown}:${at}`,
  }),
  ui.row(
    ui.button("Copy", () => navigator.clipboard?.writeText(rows().map((row) => [row.kind, row.page, row.detail].filter(Boolean).join("  ")).join("\n"))),
    ui.button("Forget the saved catalog", () => {
      ext.storage.remove(key());
      state.busy = "Forgotten. The next check saves the catalog again.";
    }, { red: true }),
  ),
]);

ext.ui.command(":catalog", () => view.open());
ext.ui.menu("Catalog watch", () => view.open());
