const ext = oc.extension();
const { xml, INK, cut, View, overlay, work, stop, room, kindOf, KINDS, read, silent, fired, forget, floor, boxesIn, shortName, canRead, unread, readAll, chosen, note, drawLines, drawLight } = ext.parts;

const LIT = 900;
const SOON = 500;
const LIST = xml.CARD + 8;
const SHOWN = { all: "Showing every box", box: "Showing this box", stack: "Showing this stack" };
const state = ext.state({ show: "all", box: 0 });
const lit = new Map();
// The furni of the room by id, as it was when something last moved.
let items = new Map();
let halted = false;
// Counts the rooms and windows, so a reading that was cut off does not halt the next one.
let visit = 0;

const layer = overlay(
  {
    lines: (pen) => drawLines(pen, items, chosen(items, state), { outlines: state.show !== "all" }),
    light: (pen) => drawLight(pen, items, chosen(items, state).filter(({ id }) => lit.has(id))),
  },
  { wanted: () => view.isOpen, closed: () => end() },
);
const refresh = () => {
  layer.redraw();
  view.render();
};

let waiting = null;
// A room arrives in parts, so reading starts a moment later.
const readSoon = () => {
  waiting?.();
  waiting = ext.setTimeout(async () => {
    waiting = null;
    if (!view.isOpen || halted || !canRead() || !unread().length) return;
    // A reading of the room before this one can still be winding down.
    if (work.busy) return readSoon();
    const at = visit;
    if (!(await readAll(unread())) && at === visit) halted = true;
    refresh();
    if (!halted) readSoon();
  }, SOON);
};
// The room tells of every step somebody takes. Only furni that is elsewhere matters.
let placed = "";
const changed = () => {
  if (!view.isOpen) return end();
  items = floor();
  const now = `${ext.game.room?.id} ${[...items.values()].map(({ id, x, y, z, dir }) => `${id} ${x} ${y} ${z} ${dir}`).join()}`;
  if (now === placed) return;
  placed = now;
  refresh();
  readSoon();
};
const drop = () => {
  visit++;
  if (work.busy) stop();
  lit.clear();
};

function fire(id) {
  if (!note(id, items)) return;
  lit.set(id, Date.now() + LIT);
  layer.redraw("light");
  view.render();
  ext.setTimeout(() => {
    if (lit.get(id) > Date.now()) return;
    lit.delete(id);
    layer.redraw("light");
  }, LIT + 20);
}
// The hotel shows that a box fired by changing its state.
const onData = {
  ObjectDataUpdate: (parser) => fire(Number(parser.id)),
  ObjectsDataUpdate: (parser) => {
    for (let at = 0; at < parser.objectCount; at++) fire(Number(parser.getObjectData(at).id));
  },
};

function pick(id) {
  const item = items.get(id);
  if (!item || !kindOf(item.className)) return;
  state.box = id;
  refresh();
}
const showOnly = (show) => () => {
  state.show = show;
  refresh();
};

// Everything that watches the room is only there while the window is open.
let stops = [];
function start() {
  layer.show(true);
  if (stops.length) return;
  halted = false;
  placed = "";
  stops = [
    ext.game.watch(changed),
    ext.packets.intercept("out", "ClickFurni", ({ args: [id] }) => pick(Number(id))),
    ext.packets.intercept("in", "WiredPermissions", () => {
      view.render();
      readSoon();
    }),
    ...Object.entries(onData).map(([name, run]) => ext.own(oc.onMessage(name, ext.guard(run, "a box that fired")))),
  ];
  changed();
  readSoon();
}
function end() {
  stops.forEach((off) => off());
  stops = [];
  drop();
  waiting?.();
  layer.show(false);
}

work.watch(() => stops.length && layer.redraw("lines"));
ext.game.on("roomLeave", drop);
ext.game.on("roomEnter", () => {
  drop();
  forget();
  halted = false;
  Object.assign(state, { show: "all", box: 0 });
});
// A box that is saved holds something else.
ext.packets.intercept("out", ["UpdateTrigger", "UpdateAction", "UpdateCondition", "UpdateAddon", "UpdateSelector", "UpdateVariable"], ({ args: [id] }) => {
  read.delete(id);
  if (stops.length) readSoon();
});

const many = (number, one, more = `${one}s`) => `${number.toLocaleString("en")} ${number === 1 ? one : more}`;
const readNow = () => {
  if (work.busy) {
    halted = true;
    return stop();
  }
  halted = false;
  silent.clear();
  readSoon();
};

function card(boxes) {
  const picked = items.get(state.box);
  const missing = boxes.filter(({ id }) => !read.has(id)).length;
  const reading = work.busy ? `Reading ${work.done.toLocaleString("en")} of ${work.total.toLocaleString("en")}` : "";
  const trouble = !ext.game.room || !boxes.length ? "" : !canRead() ? "No rights to read" : reading || (missing ? `${many(missing, "box", "boxes")} not read` : "");
  const again = canRead() && (work.busy || missing) ? [work.busy ? "Stop" : "Read", readNow] : null;
  const filters = [["This box", showOnly("box")], ["This stack", showOnly("stack")], (state.show === "all" && again) || ["Every box", showOnly("all")]];
  const buttons = picked ? filters : again ? [again] : [];
  const uses = picked && read.get(picked.id)?.filter((id) => items.has(id)).length;
  view.card("box", {
    title: picked ? shortName(picked.className) : !ext.game.room ? "Not in a room" : boxes.length ? many(boxes.length, "wired box", "wired boxes") : "No wired here",
    from: picked ? `${KINDS[kindOf(picked.className)]}, tile ${picked.x}, ${picked.y}${uses === undefined ? "" : `, ${uses} furni`}` : boxes.length ? "No box picked" : "",
    status: trouble || (picked ? SHOWN[state.show] : ""),
    tone: trouble ? INK.amber : INK.green,
    buttons,
  });
}

const view = new View({
  id: "wired_view",
  title: "Wired view",
  width: 400,
  height: 480,
  pages: {
    lines: {
      xml: (w, h) => xml.about(0, 0, w, "box", "none") + xml.heading(2, LIST, "Fired last") + xml.table(0, LIST + 22, w, h - LIST - 22, "fired"),
      setUp(page) {
        page.table("fired", [["Time", ({ time }) => time, 0.2], ["Box", ({ name, times }) => cut(times > 1 ? `${times} x ${name}` : name, 190), 0.6], ["Tile", ({ tile }) => tile, 0.2]], ({ key }) => key, ({ id }) => pick(id));
      },
      draw(page) {
        card(boxesIn(items));
        page.tables.fired.show(fired, null);
      },
    },
  },
  head: () => {
    const boxes = boxesIn(items);
    return ["Lines", boxes.length ? `${boxes.filter(({ id }) => read.has(id)).length.toLocaleString("en")} of ${many(boxes.length, "box", "boxes")} read` : "No boxes"];
  },
  watch: work,
  command: ":lines",
  onOpen: start,
});
