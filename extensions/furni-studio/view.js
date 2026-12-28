const ext = oc.extension();
const { View, xml, INK, everyFurni, furniByKey, searched, picking, pickFurni, pickButton, optionsOf, animationOf, TICK, boundsOf, frameCanvas, sheetCanvas, gifBlob, pngBlob, showPicture, download, fileName, SAVES } = ext.parts;
const { card, line, menu, field, table, action } = xml;

const ZOOMS = [[1, "Size 1x"], [2, "Size 2x"], [3, "Size 3x"], [4, "Size 4x"]];
const BACKS = [["", "See through"], ["#ffffff", "White"], ["#e9e9e1", "Grey"], ["#0f3f55", "Blue"], ["#000000", "Black"]];
const SHOWN = 200;
const MENU = 26;

const options = ext.state({ zoom: 2, back: "" }, { persist: true });
const state = ext.state({ key: ext.storage.get("furni", ""), find: "", direction: -1, state: 0, paused: false, busy: "", version: 0 });
let choices = { directions: [], states: [] };
let animation = null;
let loaded = "";

const item = () => furniByKey(state.key);
const choose = (key) => {
  if (key === state.key) return;
  Object.assign(state, { key, direction: -1, state: 0 });
  ext.storage.set("furni", key);
};
pickFurni((picked) => choose(`${picked.wall ? "w" : "f"} ${picked.typeId}`));
// The same furni in other colours.
const lineOf = (of) => `${of.wall ? "w" : "f"} ${of.icon}`;
const coloursOf = (of) => (of ? everyFurni().filter((each) => lineOf(each) === lineOf(of)) : []);
// One row for all colours of a furni, the one that is chosen standing for them.
const oneOfEach = (items) => {
  const rows = new Map();
  for (const each of items) if (!rows.has(lineOf(each)) || each.key === state.key) rows.set(lineOf(each), each);
  return [...rows.values()];
};

// Draws what is chosen, when it is something else than what is drawn.
async function load() {
  const of = item();
  const wanted = `${state.key} ${state.direction} ${state.state}`;
  if (!of || wanted === loaded) return;
  loaded = wanted;
  Object.assign(state, { busy: "Drawing" });
  try {
    const found = await optionsOf(of);
    if (wanted !== loaded) return;
    choices = found;
    // Turned the way the client shows a furni, when it can be.
    if (!found.directions.includes(state.direction)) state.direction = found.directions.includes(90) ? 90 : found.directions[0];
    if (!found.states.includes(state.state)) state.state = found.states[0];
    const now = `${state.key} ${state.direction} ${state.state}`;
    loaded = now;
    const made = await animationOf(of, state.direction, state.state);
    if (now !== loaded) return;
    animation = made.frames.length ? { ...made, bounds: boundsOf(made.frames), key: now, started: Date.now() } : null;
    state.busy = animation ? "" : "Nothing to see in this state";
  } catch (error) {
    if (!loaded.startsWith(`${state.key} `)) return;
    animation = null;
    state.busy = error.message;
  }
  state.version++;
}

// The frame that is up `ticks` after the start.
function frameAt(ticks) {
  let left = ticks % animation.ticks;
  return animation.frames.findIndex((frame) => (left -= frame.ticks) < 0);
}
let still = 0;
function tick() {
  if (!view.isOpen || !animation) return;
  if (!state.paused) still = Math.floor((Date.now() - animation.started) / TICK);
  const at = frameAt(still);
  const version = `${animation.key} ${at} ${options.zoom} ${options.back}`;
  showPicture(view, "stage", frameCanvas(animation.frames[at], animation.bounds, options.zoom, options.back), version);
}
ext.setInterval(tick, TICK);
ext.setInterval(() => !view.isOpen && (picking.on = false), 500);

const nameOf = () => {
  const of = item();
  return fileName(`${of.name} ${state.state} ${state.direction}`, "").slice(0, -1);
};
const failed = (error) => ext.ui.toast(error.message);
async function save(kind) {
  if (!animation || state.busy) return;
  const [zoom, back, name] = [options.zoom, options.back, nameOf()];
  if (kind === "png") return download(await pngBlob(frameCanvas(animation.frames[frameAt(still)], animation.bounds, zoom, back)), `${name}.png`);
  if (kind === "gif") return download(gifBlob(animation, zoom, back), `${name}.gif`);
  state.busy = "Making the sheet";
  try {
    const of = item();
    const rows = [];
    for (const direction of choices.directions) rows.push(await animationOf(of, direction, state.state));
    download(await pngBlob(sheetCanvas(rows.filter(({ frames }) => frames.length), zoom, back)), `${name}-sheet.png`);
  } finally {
    state.busy = "";
  }
}
async function copy() {
  if (!animation) return;
  const blob = pngBlob(frameCanvas(animation.frames[frameAt(still)], animation.bounds, options.zoom, options.back));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(() => ext.ui.toast("Picture copied"), () => ext.ui.toast("Could not copy"));
}

const list = () => {
  const words = state.find.trim();
  if (words) return oneOfEach(searched(everyFurni(), words)).slice(0, SHOWN);
  const room = ext.game.room;
  const here = [...new Set([...(room?.furni ?? []), ...(room?.wallItems ?? [])].map(({ wall, typeId }) => `${wall ? "w" : "f"} ${typeId}`))].map(furniByKey).filter(Boolean);
  return (here.length ? oneOfEach(here) : oneOfEach(everyFurni()).slice(0, SHOWN)).sort((a, b) => a.title.localeCompare(b.title));
};

const BUTTONS = [["copy", "Copy picture", () => copy()], ...(SAVES ? [["png", "Save PNG", () => save("png")], ["sheet", "Sprite sheet", () => save("sheet")], ["gif", "Save GIF", () => save("gif")]] : [])];

const page = {
  xml(w, h) {
    // A small window gives the list less, so that the menus keep their words.
    const LIST = w < 700 ? 176 : 220;
    const wide = w - LIST - 8;
    const stage = h - MENU * 2 - 16;
    const quarter = (wide - 24) / 4;
    const at = (column) => Math.round(column * (quarter + 8));
    return (
      card(0, 0, wide, stage, "scene",
        line(12, 9, wide - 24, "title", { ink: INK.dark, bold: true, size: 16 }) + line(12, 34, wide - 24, "from") + line(12, stage - 28, wide - 24, "note", { ink: INK.text }) +
        xml.picture(10, 56, wide - 20, stage - 90, "stage")) +
      menu(0, stage + 8, at(1) - 8, "colour") + menu(at(1), stage + 8, Math.round(quarter), "state") + menu(at(2), stage + 8, Math.round(quarter), "direction") + menu(at(3), stage + 8, wide - at(3), "zoom") +
      BUTTONS.map(([name], column) => action(at(column), stage + MENU + 16, Math.round(quarter), name, "", column ? "" : "green", 26)).join("") +
      menu(w - LIST, 0, LIST, "back") +
      field(w - LIST, 32, LIST, "find", "Search") +
      table(w - LIST, 64, LIST, h - 96, "furni") +
      action(w - LIST, h - 26, Math.floor(LIST / 2) - 4, "pick", "", "", 26) + action(w - Math.floor(LIST / 2) + 4, h - 26, Math.floor(LIST / 2) - 4, "pause", "", "", 26)
    );
  },
  setUp(view) {
    view.table("furni", [["Furni", (each) => each.title, 1]], (each) => each.key, (each) => (item() && lineOf(each) === lineOf(item()) ? null : choose(each.key)));
    view.typed("find", (words) => (state.find = words));
    const colour = { get: () => state.key, set: choose };
    view.menu("colour", () => coloursOf(item()).map((each, at, all) => [each.key, all.length > 1 ? `Colour ${at + 1}/${all.length}` : "1 colour"]), colour);
    view.menu("state", () => choices.states.map((each) => [each, `State ${each}`]), state.ref("state"));
    view.menu("direction", () => choices.directions.map((each, at) => [each, `Turn ${at + 1}/${choices.directions.length}`]), state.ref("direction"));
    view.menu("zoom", ZOOMS, options.ref("zoom"));
    view.menu("back", BACKS, options.ref("back"));
    for (const [name, , run] of BUTTONS) view.onClick(name, () => run().catch(failed));
    view.onClick("pick", () => pickButton()[1]());
    view.onClick("pause", () => (state.paused = !state.paused));
  },
  draw(view) {
    load();
    const of = item();
    const rows = list();
    view.tables.furni.show(rows, (of && rows.find((each) => lineOf(each) === lineOf(of))) ?? null);
    view.write("title", of?.title ?? (everyFurni().length ? "No furni chosen" : "Not in the hotel yet"), view.find("scene_card")?.width - 24);
    view.write("from", of ? `${of.wall ? "Wall item" : "Floor item"}, ${of.name}` : "");
    const pictures = animation ? new Set(animation.frames.map((frame) => frame.mark)).size : 0;
    view.write("note", state.busy || (!animation ? "" : [pictures > 1 ? `${pictures} frames, ${(animation.ticks * TICK / 1000).toFixed(1)} s` : "Does not move", `${animation.bounds.width * options.zoom} by ${animation.bounds.height * options.zoom} pixels`].join(", ")));
    if (!animation) showPicture(view, "stage", null);
    for (const [name, caption] of BUTTONS) {
      view.write(name, caption);
      view.show(name, Boolean(animation));
    }
    for (const name of ["colour", "state", "direction", "zoom"]) view.show(name, Boolean(of));
    view.show("pause", Boolean(animation) && animation.frames.length > 1);
    view.write("pick", pickButton()[0]);
    view.write("pause", state.paused ? "Play" : "Pause");
  },
};

const view = new View({
  id: "furni_studio",
  title: "Furni studio",
  command: ":furni",
  pages: { main: page },
  head: () => ["Furni studio", item()?.title ?? ""],
  watch: [options, state, picking, ext.game],
});
