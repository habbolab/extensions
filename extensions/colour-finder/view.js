const ext = oc.extension();
const { View, xml, INK, paint, everyFurni, filtered, need, have, shop, ownedCounts, sold, looks, scan, lookKey, readAll, stopReading, furniGrid, colourScore, labOf, rgbOf, hexOf, coloursIn, SHOWN, PLACES } = ext.parts;
const { about, node, background, menu, CARD } = xml;

const SWATCHES = ["#d62b2b", "#f07c1d", "#f5c518", "#8ac926", "#2e8b3d", "#1fa6a0", "#3fa9f5", "#2450b8", "#7b3fb5", "#e0569e", "#f4a9a8", "#8b5a2b", "#d9c5a0", "#ffffff", "#c4c4c4", "#808080", "#444444", "#151515"];
// Less of a furni than this in a colour, and it does not look that colour.
const LOOKS = 0.3;
const ROW = CARD + 8;
const FILTERS = ROW + 32;
const GRID = FILTERS + 32;

const options = ext.state({ colour: SWATCHES[0], shown: "all", place: "all" }, { persist: true });
const state = ext.state({ item: "" });

let ranked = { at: "", items: [] };
function found() {
  const at = `${options.colour} ${options.shown} ${options.place} ${scan.seen} ${have.version} ${shop.version} ${ext.game.room?.id}`;
  if (at === ranked.at) return ranked.items;
  const lab = labOf(...rgbOf(options.colour));
  const scored = [];
  for (const item of filtered(everyFurni(), options.shown, options.place)) {
    const look = looks.get(lookKey(item));
    const score = look ? colourScore(look, lab) : 0;
    if (score >= LOOKS) scored.push([score, item]);
  }
  ranked = { at, items: scored.sort(([a, one], [b, other]) => b - a || one.title.localeCompare(other.title)).map(([, item]) => item) };
  return ranked.items;
}
// What is still to be looked at: what is asked for first, then the rest.
let reading = "";
function look(again = false) {
  const at = `${options.shown} ${options.place} ${have.version} ${shop.version} ${ext.game.room?.id}`;
  const items = everyFurni();
  if (!items.length || (!again && at === reading)) return;
  reading = at;
  const first = filtered(items, options.shown, options.place);
  readAll([...new Set([...first, ...items])], () => view.isOpen);
}

const grid = furniGrid("furni", (item) => {
  state.item = item.key;
});
const swatch = (x, width, at) =>
  node("region", { x, y: 0, width, height: 24, params: 17, style: 0, name: `swatch_${at}`, treshold: 0 },
    background(0, 0, width, 24, "ff222222", `swatch_${at}_on`, "", { visible: "false" }) + background(2, 2, width - 4, 20, "ff9a9a92", "", background(1, 1, width - 6, 18, `ff${SWATCHES[at].slice(1)}`, "")));

const progress = () => {
  if (scan.failed) return "The pictures do not load";
  if (scan.done < scan.total) return `Looked at ${scan.done.toLocaleString("en")} of ${scan.total.toLocaleString("en")}`;
  return "";
};

function card(view) {
  const items = found();
  const item = items.find((each) => each.key === state.item) ?? items[0];
  const busy = have.busy ? "Reading your inventory" : shop.busy ? "Reading the catalog" : "";
  if (!item) {
    view.card("item", { title: !everyFurni().length ? "Not in the hotel yet" : "Nothing found", status: busy || progress(), tone: INK.grey, buttons: scan.failed ? [["Try again", () => look(true)]] : [] });
    paint(view, "item_picture", null);
    return item;
  }
  const count = ownedCounts().get(item.key);
  const listed = sold(item);
  const main = coloursIn(looks.get(lookKey(item)))[0];
  view.card("item", {
    title: item.title,
    from: `${item.wall ? "Wall item" : "Floor item"}, ${item.name}`,
    status: count ? `You have ${count}` : have.read ? "You do not have it" : "",
    tone: count ? INK.green : INK.amber,
    counts: [listed === null ? "" : listed ? "In the catalog" : "Not in the catalog", `Main colour ${hexOf(main.rgb)}`].filter(Boolean).join(", "),
    line: busy || progress(),
    buttons: [
      ["Copy name", () => navigator.clipboard.writeText(item.name).then(() => ext.ui.toast(`Copied ${item.name}`), () => ext.ui.toast("Could not copy"))],
      ["Use its colour", () => (options.colour = hexOf(main.rgb))],
      ...(scan.failed ? [["Try again", () => look(true)]] : []),
    ],
  });
  paint(view, "item_picture", item);
  return item;
}

const page = {
  xml(w, h) {
    const hex = 90;
    const width = Math.floor((w - hex - 8) / SWATCHES.length);
    return about(0, 0, w, "item") +
      xml.container(0, ROW, w - hex - 8, 24, "swatches", SWATCHES.map((_, at) => swatch(at * width, width - 1, at)).join("")) +
      xml.field(w - hex, ROW, hex, "hex", "#rrggbb") +
      menu(0, FILTERS, 180, "shown") + menu(188, FILTERS, 160, "place") +
      grid.xml(0, GRID, w, h - GRID);
  },
  setUp(view) {
    SWATCHES.forEach((colour, at) => view.onClick(`swatch_${at}`, () => (options.colour = colour)));
    view.typed("hex", (words) => {
      const rgb = rgbOf(words);
      if (rgb) options.colour = hexOf(rgb);
    });
    view.menu("shown", SHOWN, options.ref("shown"));
    view.menu("place", PLACES, options.ref("place"));
    grid.setUp(view);
  },
  draw(view) {
    need(options.shown);
    look();
    SWATCHES.forEach((colour, at) => view.show(`swatch_${at}_on`, colour === options.colour));
    const item = card(view);
    const waiting = scan.done < scan.total || have.busy || shop.busy;
    grid.draw(view, found(), { chosen: item?.key, list: `${options.colour} ${options.shown} ${options.place}`, empty: waiting ? "Still looking" : "Nothing in this colour" });
  },
};

const view = new View({
  id: "colour_finder",
  title: "Colour finder",
  command: ":colours",
  pages: { main: page },
  head: () => ["Colour finder", options.colour],
  watch: [options, state, scan, have, shop, ext.game],
});
view.redraw = () => view.render();
ext.setInterval(() => !view.isOpen && scan.busy && stopReading(), 500);
view.onOpen = () => (reading = "");
