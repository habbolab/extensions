const ext = oc.extension();
const { View, xml, INK, paint, everyFurni, furniByKey, filtered, need, searched, have, shop, ownedCounts, sold, looks, scan, lookKey, opened, read, readAll, stopReading, furniGrid, nearest, coloursIn, hexOf, SHOWN, PLACES, picking, pickFurni, pickButton } = ext.parts;
const { about, menu, field, CARD } = xml;

const MATCHES = [["both", "Colour and shape"], ["colour", "Colour"], ["shape", "Shape"]];
const ROW = CARD + 8;
const FILTERS = ROW + 32;
const GRID = FILTERS + 32;

const options = ext.state({ match: "both", shown: "all", place: "all" }, { persist: true });
const state = ext.state({ subject: ext.storage.get("subject", ""), item: "", find: "" });
const choose = (item) => {
  Object.assign(state, { subject: item.key, item: "", find: "" });
  ext.storage.set("subject", item.key);
  view.fill("find", "");
  view.show("find_hint", true);
};

pickFurni((picked) => {
  const item = furniByKey(`${picked.wall ? "w" : "f"} ${picked.typeId}`);
  if (item) choose(item);
  else ext.ui.toast("Nothing is known of this furni");
});

let ranked = { at: "", items: [] };
function alike() {
  const subject = furniByKey(state.subject);
  const look = subject && looks.get(lookKey(subject));
  const at = `${state.subject} ${Boolean(look)} ${options.match} ${options.shown} ${options.place} ${scan.seen} ${have.version} ${shop.version}`;
  if (at === ranked.at) return ranked.items;
  let items = [];
  if (look) {
    const candidates = new Map(filtered(everyFurni(), options.shown, options.place).map((item) => [lookKey(item), item]));
    candidates.delete(lookKey(subject));
    items = nearest(look, candidates.keys(), looks, options.match).map(([key]) => candidates.get(key));
  }
  ranked = { at, items };
  return items;
}
// The picked furni first, then what may be shown, then the rest.
let reading = "";
async function lookAround(again = false) {
  const at = `${state.subject} ${options.shown} ${options.place} ${have.version} ${shop.version}`;
  const items = everyFurni();
  if (!items.length || (!again && at === reading)) return;
  reading = at;
  const subject = furniByKey(state.subject);
  await opened();
  if (subject && !looks.has(lookKey(subject))) await read(subject).catch(() => {});
  view.render();
  if (at === reading && view.isOpen) readAll([...new Set([...filtered(items, options.shown, options.place), ...items])], () => view.isOpen);
}

const found = () => (state.find.trim() ? searched(filtered(everyFurni(), options.shown, options.place), state.find).slice(0, 300) : alike());
const grid = furniGrid("furni", (item) => (state.find.trim() ? choose(item) : (state.item = item.key)));

const progress = () => {
  if (scan.failed) return "The pictures do not load";
  return scan.done < scan.total ? `Looked at ${scan.done.toLocaleString("en")} of ${scan.total.toLocaleString("en")}` : "";
};
function card(view, items) {
  const subject = furniByKey(state.subject);
  const picked = items.find((item) => item.key === state.item);
  const item = picked ?? subject;
  const busy = picking.on ? "Picking in the room" : have.busy ? "Reading your inventory" : shop.busy ? "Reading the catalog" : "";
  if (!item) {
    view.card("item", { title: "No furni picked", status: busy, line: progress(), buttons: [pickButton()] });
    paint(view, "item_picture", null);
    return item;
  }
  const count = ownedCounts().get(item.key);
  const look = looks.get(lookKey(item));
  const listed = sold(item);
  view.card("item", {
    title: item.title,
    from: `${picked ? `Looks like ${subject.title}` : item.wall ? "Wall item" : "Floor item"}, ${item.name}`,
    status: busy || (count ? `You have ${count}` : have.read ? "You do not have it" : ""),
    tone: busy || count ? INK.green : INK.amber,
    counts: [listed === null ? "" : listed ? "In the catalog" : "Not in the catalog", look ? `Main colour ${hexOf(coloursIn(look)[0].rgb)}` : look === null ? "It has no icon" : ""].filter(Boolean).join(", "),
    line: progress(),
    buttons: [
      pickButton(),
      picked ? ["More like this", () => choose(picked)] : ["Copy name", () => copy(item)],
      ...(picked ? [["Copy name", () => copy(item)]] : scan.failed ? [["Try again", () => lookAround(true)]] : []),
    ],
  });
  paint(view, "item_picture", item);
  return item;
}
const copy = (item) => navigator.clipboard.writeText(item.name).then(() => ext.ui.toast(`Copied ${item.name}`), () => ext.ui.toast("Could not copy"));

const page = {
  xml: (w, h) => about(0, 0, w, "item") + field(0, ROW, w - 188, "find", "Search") + menu(w - 180, ROW, 180, "match") + menu(0, FILTERS, 180, "shown") + menu(188, FILTERS, 160, "place") + grid.xml(0, GRID, w, h - GRID),
  setUp(view) {
    view.typed("find", (words) => (state.find = words));
    view.menu("match", MATCHES, options.ref("match"));
    view.menu("shown", SHOWN, options.ref("shown"));
    view.menu("place", PLACES, options.ref("place"));
    grid.setUp(view);
  },
  draw(view) {
    need(options.shown);
    lookAround();
    const items = found();
    card(view, items);
    const waiting = scan.done < scan.total || have.busy || shop.busy;
    const empty = state.find.trim() ? "Nothing found" : !state.subject ? "Nothing picked" : waiting ? "Still looking" : "Nothing like it";
    grid.draw(view, items, { chosen: state.item, list: `${state.subject} ${state.find} ${options.match} ${options.shown} ${options.place}`, empty });
  },
};

const view = new View({
  id: "look_alike",
  title: "Look-alike",
  command: ":alike",
  pages: { main: page },
  head: () => ["Look-alike", furniByKey(state.subject)?.title ?? ""],
  watch: [options, state, picking, scan, have, shop, ext.game],
});
view.redraw = () => view.render();
ext.setInterval(() => {
  if (view.isOpen) return;
  picking.on = false;
  if (scan.busy) stopReading();
}, 500);
view.onOpen = () => (reading = "");
