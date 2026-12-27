const ext = oc.extension();
const { xml, INK, View, work, onVisit, roomId, WALL } = ext.parts;
const { move, inSight, spotOf, writePlace, middle, items, putBack, onWall } = ext.parts;
const { bag, readBag, placesOf, showGhosts, clearGhosts, made, standing, placeMany, pickUpMade, many } = ext.parts;
const { COLUMNS, ROWS, MOST, textCells, pictureCells, fitPicture, sizeOf } = ext.parts;
const { itemsPage, linePage, wallState, wallSaved, picked, togglePicked, lastPicked, pictureOf, paint, busyCard, report, reportTone, numberOf, typedNumber, SIDES, STEPS, ARROWS, arrows, flow, pressed, wallHere } = ext.parts;
const { label, field, action, well, node, picture } = xml;

const EMPTY = "0".repeat(COLUMNS * ROWS);
const state = ext.state({ start: null, pixels: null, width: 0 });
const saved = ext.state({ kind: "", apart: "16", slant: true, side: "r", step: "1", show: true, text: "", grid: EMPTY, dark: "50" }, { persist: "drawing" });

const kindNow = () => bag.kinds.find(({ key }) => key === saved.kind) ?? bag.kinds[0];
const gridCells = () => [...saved.grid].flatMap((bit, at) => (bit === "1" ? [[at % COLUMNS, Math.floor(at / COLUMNS)]] : []));
const cellsOf = (page) => (page === "write" ? textCells(saved.text) : gridCells());
const start = () => (state.start ??= middle(saved.side));
const places = (page) => (start() ? placesOf(cellsOf(page), start(), { pitch: numberOf(saved.apart, 1, 100), slant: saved.slant }) : []);
const nudge = (across, down) => start() && (state.start = inSight(move(state.start, across * saved.step, down * saved.step)));
const turnTo = (side) => {
  if (state.start && state.start.side !== side) {
    const other = { ...state.start, side };
    const [[x, y], [a, b]] = [spotOf(state.start), spotOf(other)];
    state.start = inSight(move(other, x - a, y - b));
  }
};

const setCells = (cells) => {
  const bits = Array(COLUMNS * ROWS).fill("0");
  for (const [x, y] of cells) if (x < COLUMNS && y < ROWS) bits[y * COLUMNS + x] = "1";
  saved.grid = bits.join("");
};
const trace = () => state.pixels && setCells(pictureCells(state.pixels, state.width, numberOf(saved.dark, 0, 100)));
async function openPicture(file) {
  const image = await createImageBitmap(file);
  const [width, height] = fitPicture(image.width, image.height);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const pen = canvas.getContext("2d");
  pen.drawImage(image, 0, 0, width, height);
  Object.assign(state, { pixels: pen.getImageData(0, 0, width, height).data, width });
  trace();
}
const pickFile = () => {
  const chooser = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
  chooser.onchange = () => chooser.files[0] && openPicture(chooser.files[0]).catch(() => ext.ui.toast("This is not a picture"));
  chooser.click();
};

const COLORS = { paper: [255, 255, 255], line: [222, 222, 214], on: [51, 51, 51] };
const sheets = new Map();
let size = 2;
const drawSheet = (view, name, cells) => {
  const key = JSON.stringify(cells);
  if (sheets.get(name) === key) return;
  sheets.set(name, key);
  const [width, height] = [COLUMNS * size, ROWS * size];
  const on = new Set(cells.map(([x, y]) => y * COLUMNS + x));
  const bytes = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < width * height; at++) {
    const [x, y] = [at % width, Math.floor(at / width)];
    const edge = size > 3 && (x % size === size - 1 || y % size === size - 1);
    const filled = on.has(Math.floor(y / size) * COLUMNS + Math.floor(x / size));
    bytes.set([...(edge ? COLORS.line : filled ? COLORS.on : COLORS.paper), 255], at * 4);
  }
  view.find(name).bitmap = oc.class("BitmapData").fromRgbaBytes(width, height, bytes);
};

const page = (name, tools, setUp) => ({
  xml: (w, h) => {
    const [first, second] = flow(w, 138, 32, [
      [176, (x, y) => xml.menu(x, y, 176, `${name}_kind`)],
      [100, (x, y) => xml.menu(x, y, 100, `${name}_side`)],
      [82, (x, y) => label(x + 2, y + 3, 40, 17, "Apart", "", { tint: INK.small }) + field(x + 42, y, 40, `${name}_apart`)],
      [120, (x, y) => xml.checkbox(x + 4, y + 1, 116, `${name}_slant`, "Along the wall")],
      [78, (x, y) => xml.checkbox(x, y + 1, 78, `${name}_show`, "Preview")],
    ]);
    const [third, below] = flow(w, second + 32, 32, [...arrows(`${name}_go`), [92, (x, y) => xml.menu(x, y, 92, `${name}_step`)], pressed(88, `${name}_middle`, "Middle"), pressed(88, `${name}_picked`, "At picked")]);
    const top = below + 24;
    size = Math.max(2, Math.floor(Math.min((w - 10) / COLUMNS, (h - top - 10) / ROWS)));
    const [wide, high] = [COLUMNS * size, ROWS * size];
    const side = Math.floor((w - wide) / 2);
    return xml.about(0, 0, w, name) + first + tools(w, second) + third + label(2, below + 3, w, 17, "", `${name}_size`, { tint: INK.small, style: "u_bold" }) +
      well(0, top, w, high + 10, `${name}_well`, picture(side, 5, wide, high, `${name}_sheet`) + node("region", { x: side, y: 5, width: wide, height: high, params: 17, style: 0, name: `${name}_hit`, treshold: 0 }));
  },
  setUp(view) {
    sheets.delete(`${name}_sheet`);
    view.menu(`${name}_kind`, () => (bag.kinds.length ? bag.kinds.map(({ key, name: title, count }) => [key, `${count} x ${title}`]) : [["", bag.read ? "No wall items" : "Reading"]]), { get: () => kindNow()?.key ?? "", set: (key) => (saved.kind = key) });
    view.menu(`${name}_side`, SIDES, { get: () => saved.side, set: (side) => (turnTo(side), (saved.side = side)) });
    view.menu(`${name}_step`, STEPS, saved.ref("step"));
    typedNumber(view, `${name}_apart`, saved.ref("apart"));
    view.box(`${name}_slant`, saved.ref("slant"));
    view.box(`${name}_show`, saved.ref("show"));
    for (const [way, by] of Object.entries(ARROWS)) view.onClick(`${name}_go_${way}`, () => nudge(...by));
    view.onClick(`${name}_middle`, () => (state.start = middle(saved.side)));
    view.onClick(`${name}_picked`, () => {
      const place = lastPicked()?.shown;
      if (place) Object.assign(state, { start: place }), (saved.side = place.side);
      else ext.ui.toast("Pick a wall item under Items first");
    });
    setUp(view);
  },
  draw(view) {
    const kind = kindNow();
    const cells = cellsOf(name);
    const have = kind?.count ?? 0;
    const placed = standing().length;
    const fits = cells.length <= Math.min(have, MOST);
    const spots = roomId() ? places(name) : [];
    const [wide, high] = sizeOf(cells);
    view.card(name, busyCard() || {
      title: kind?.name ?? (bag.read ? "No wall items" : "Reading your inventory"),
      from: kind ? `${have} in your inventory` : "",
      status: cells.length > MOST ? `Needs ${cells.length}, at most ${MOST} at a time` : cells.length ? `Needs ${cells.length}` : name === "write" ? "Nothing written" : "Nothing drawn",
      tone: fits ? (cells.length ? INK.green : INK.soft) : INK.red,
      counts: placed ? `${placed} placed here` : "",
      line: report() || (state.start && roomId() ? writePlace(state.start) : wallHere()),
      buttons: [cells.length && fits && spots.length && ["Place", () => placeMany(kind, spots)], placed && ["Pick up", pickUpMade]].filter(Boolean),
    });
    paint(view, `${name}_picture`, kind && pictureOf(view, kind.type, kind.data));
    view.write(`${name}_size`, cells.length ? `${wide} x ${high}` : "Empty");
    drawSheet(view, `${name}_sheet`, cells.filter(([x, y]) => x < COLUMNS && y < ROWS));
    if (work.busy) return;
    if (saved.show && kind && cells.length <= MOST) showGhosts(kind, spots);
    else clearGhosts();
  },
});

const writePage = page("write", (w, y) => field(0, y, w, "words", "Text"), (view) => {
  view.fill("words", saved.text);
  view.typed("words", (text) => (saved.text = text));
});

let brush = null;
const drawPage = page("draw", (w, y) => action(0, y, 84, "open", "Picture") + action(90, y, 84, "clear", "Clear") + action(180, y, 84, "turn", "Invert") + label(276, y + 3, 50, 17, "Dark %", "", { tint: INK.small }) + field(328, y, 48, "dark"), (view) => {
  const hit = view.find("draw_hit");
  const events = oc.class("WindowMouseEvent");
  const paintAt = ({ localX, localY }, begin) => {
      const [x, y] = [Math.floor(localX / size), Math.floor(localY / size)];
    if (x < 0 || y < 0 || x >= COLUMNS || y >= ROWS) return;
    const at = y * COLUMNS + x;
    if (begin) brush = saved.grid[at] === "1" ? "0" : "1";
    if (brush !== null && saved.grid[at] !== brush) saved.grid = saved.grid.slice(0, at) + brush + saved.grid.slice(at + 1);
  };
  hit.addEventListener(events.DOWN, ext.guard((event) => paintAt(event, true), "drawing"));
  hit.addEventListener(events.MOVE, ext.guard((event) => paintAt(event), "drawing"));
  for (const end of [events.UP, events.UP_OUTSIDE, events.OUT]) hit.addEventListener(end, () => (brush = null));
  view.onClick("open", pickFile);
  view.onClick("clear", () => (Object.assign(state, { pixels: null }), (saved.grid = EMPTY)));
  view.onClick("turn", () => (saved.grid = [...saved.grid].map((bit) => (bit === "1" ? "0" : "1")).join("")));
  typedNumber(view, "dark", { get: () => saved.dark, set: (text) => ((saved.dark = text), trace()) });
});

const HEADS = { items: "Items", line: "Line up", write: "Write", draw: "Draw" };
const MAKES = ["write", "draw"];
const view = new View({
  id: "wall_items",
  title: "Wall items",
  sections: Object.entries(HEADS),
  pages: { items: itemsPage, line: linePage, write: writePage, draw: drawPage },
  head: (page) => [HEADS[page], work.busy ? `${work.title}, ${work.done} of ${work.total}` : wallHere()],
  foot: () => [ext.parts.roomName(), ext.parts.rights() ? "You can build here" : roomId() ? "Your own items only" : ""],
  watch: [ext.game, wallState, wallSaved, picked, state, saved, bag, made, work, ext.parts.undo, { watch: onWall }, { watch: (run) => onVisit(run) }],
  command: ":walls",
});

// Nothing you only see yourself stays behind when the window closes or shows something else.
let counted = 0;
const tidy = () => {
  const { isOpen } = view;
  // The client takes a moment to add the items of a big room.
  const count = isOpen ? items().length : 0;
  if (count !== counted) view.render();
  counted = count;
  if ((!isOpen || !MAKES.includes(view.state.page)) && !work.busy) clearGhosts();
  if (!isOpen && !work.busy && ext.parts.draft.size) putBack();
};
ext.setInterval(tidy, 500);
view.state.watch(() => {
  tidy();
  if (MAKES.includes(view.state.page) && !bag.read) readBag();
});
onVisit((named) => named || (state.start = null));

// A click on a wall item in the room picks it too, while the list is open.
let listening = false;
const listen = () => {
  const events = ext.game.engine?.events;
  if (listening || !events) return;
  listening = true;
  const { SELECTED } = oc.class("RoomEngineObjectEvent");
  const clicked = ext.guard(({ category, objectId }) => category === WALL && objectId > 0 && view.isOpen && view.state.page === "items" && !work.busy && togglePicked(objectId), "picking a wall item");
  events.addEventListener(SELECTED, clicked);
  ext.own(() => events.removeEventListener(SELECTED, clicked));
};
view.onOpen = listen;

Object.assign(ext.parts, { view, wallDrawing: saved, wallMake: state, setCells, openPicture });
