const ext = oc.extension();
const { View, xml, INK, work, stop, room, roomName, watchRoom, whole, rights, sizeOf, titleOf, stackAt, inArea, here, agree, inRoom, count, change, undo, lastOf, journal, dragged, turned, aligned, fit, paint, heightText } = ext.parts;
const { node, well, action } = xml;

const BAR = 34;
const ALIGN = [["left", "Left"], ["right", "Right"], ["top", "Top"], ["bottom", "Bottom"], ["height", "Height"]];

const state = ext.state({ picked: [], hover: "" });
// A press on the sheet, until the mouse is let go.
let press = null;
let map = null;

const pickedItems = () => state.picked.map((id) => room.floor.get(id)).filter(Boolean);

const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    if (error.message !== "Stopped") ext.ui.toast(error.message);
  }
}, "a button");

// Says how many and where, and checks that it is still that room before anything is sent.
async function move(title, plan) {
  if (!rights()) throw new Error("You can not build here");
  const same = await here();
  const targets = plan();
  if (!targets.length) return;
  await agree(`${title} ${count(targets.length)} furni ${inRoom()}?`, title);
  same();
  await change(title === "Move" ? "Moving" : title === "Turn" ? "Turning" : "Aligning", targets);
  if (work.failed) ext.ui.toast(work.note);
  else if (work.problems.length) ext.ui.toast(`${work.problems[0].what}: ${work.problems[0].why}`);
}

const offset = () => (press?.kind === "drag" && press.to ? [press.to[0] - press.from[0], press.to[1] - press.from[1]] : null);
const bandOf = () => {
  if (press?.kind !== "band") return null;
  const [a, b] = press.from;
  const [c, d] = press.to ?? press.from;
  return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(a - c) + 1, h: Math.abs(b - d) + 1 };
};
function ghosts() {
  const by = offset();
  if (!by || (!by[0] && !by[1])) return [];
  return pickedItems().map((item) => ({ ...item, x: item.x + by[0], y: item.y + by[1] }));
}

// A click on what is picked already goes one down in the stack.
function down({ localX, localY, shiftKey, ctrlKey }) {
  if (!map || work.busy) return;
  const tile = map.tileAt(localX, localY);
  const stack = stackAt(...tile);
  const adding = shiftKey || ctrlKey;
  const held = stack.find(({ id }) => state.picked.includes(id));
  if (!stack.length) {
    if (!adding) state.picked = [];
    press = { kind: "band", from: tile };
  } else if (adding) {
    state.picked = held ? state.picked.filter((id) => id !== held.id) : [...state.picked, stack[0].id];
  } else {
    if (!held) state.picked = [stack[0].id];
    press = { kind: "drag", from: tile, grabbed: held ?? stack[0], again: Boolean(held) };
  }
  view.render();
}
function over({ localX, localY }) {
  if (!map) return;
  const tile = map.tileAt(localX, localY);
  const top = stackAt(...tile)[0];
  const words = top ? `Tile ${tile.join(", ")}, ${titleOf(top.name)}, height ${heightText(top.z)}` : `Tile ${tile.join(", ")}`;
  if (press && String(press.to) !== String(tile)) {
    press.to = tile;
    press.moved ||= String(tile) !== String(press.from);
    view.render();
  }
  if (state.hover !== words) state.hover = words;
}
const up = act(async () => {
  const [done, band, by] = [press, bandOf(), offset()];
  press = null;
  if (!done) return;
  if (band) state.picked = [...new Set([...state.picked, ...inArea(band).map(({ id }) => id)])];
  else if (done.moved && by && (by[0] || by[1])) {
    const ids = [...state.picked];
    await move("Move", () => dragged(ids.map((id) => room.floor.get(id)).filter(Boolean), room.floor.get(done.grabbed.id) ?? done.grabbed, by));
  } else if (done.again && !done.moved) {
    const stack = stackAt(...done.from);
    state.picked = [stack[(stack.findIndex(({ id }) => id === done.grabbed.id) + 1) % stack.length].id];
  }
  view.render();
});

const turn = act(() => move("Turn", () => turned(pickedItems())));
const align = (side) => act(() => move("Align", () => aligned(pickedItems(), side)));

watchRoom((type) => {
  if (type === "room") {
    press = null;
    Object.assign(state, { picked: [], hover: "" });
  }
  view.render();
});
// The server is the one that says where furni is, so a room is drawn once it was described.
const ready = () => Boolean(ext.game.room && room.complete && room.map && room.id === ext.game.room.id);

let drawn = "";
function sheet(view) {
  const element = view.find("sheet");
  const [width, height] = [element.width, element.height];
  map = ready() ? fit(width, height) : null;
  view.show("sheet", Boolean(map));
  view.show("read", Boolean(ext.game.room) && !ready());
  view.write("empty", map ? "" : ext.game.room ? "" : "Not in a room");
  if (!map) return (drawn = "");
  const paper = Object.assign(document.createElement("canvas"), { width, height });
  const pen = paper.getContext("2d");
  paint(pen, map, { picked: pickedItems(), ghosts: ghosts(), band: bandOf() });
  const picture = paper.toDataURL();
  if (picture === drawn && element.bitmap) return;
  drawn = picture;
  element.bitmap = oc.class("BitmapData").fromRgbaBytes(width, height, pen.getImageData(0, 0, width, height).data);
}

function words() {
  if (work.busy) return `${work.step}, ${work.done} of ${work.total}`;
  const items = pickedItems();
  if (!items.length) return state.hover;
  const [item] = items;
  if (items.length > 1) return `${count(items.length)} furni picked, heights ${heightText(Math.min(...items.map(({ z }) => z)))} to ${heightText(Math.max(...items.map(({ z }) => z)))}`;
  const [w, h] = sizeOf(item.name, item.dir);
  return `${titleOf(item.name)}, tile ${item.x}, ${item.y}, height ${heightText(item.z)}, ${w} x ${h}`;
}

const view = new View({
  id: "top_view",
  title: "Top view",
  height: 680,
  pages: {
    top: {
      xml: (w, h) => {
        const wide = Math.floor((w - 6 * 6) / 7);
        const buttons = [["turn", "Turn"], ...ALIGN, ["back", "Undo"]];
        return buttons.map(([name, caption], at) => action(at * (wide + 6), 0, wide, name, caption, name === "turn" ? "green" : "", 28)).join("") +
          xml.label(2, BAR + 2, w - 4, 17, "", "words", { tint: INK.small, style: "u_bold" }) +
          well(0, BAR + 24, w, h - BAR - 24, "sheet_well",
            node("bitmap", { x: 6, y: 6, width: w - 12, height: h - BAR - 36, params: 16, style: 0, name: "sheet" }) +
            xml.label(6, (h - BAR - 36) / 2, w - 12, 17, "", "empty", { tint: INK.grey, align: "center" }) +
            action((w - 120) / 2, (h - BAR - 36) / 2 - 8, 120, "read", "Read room", "green", 28) +
            node("region", { x: 6, y: 6, width: w - 12, height: h - BAR - 36, params: 17, style: 0, name: "touch", treshold: 0 }));
      },
      setUp(view) {
        const Mouse = oc.class("WindowMouseEvent");
        const on = (type, run) => view.find("touch").addEventListener(type, ext.guard(run, "the top view"));
        on(Mouse.DOWN, down);
        on(Mouse.MOVE, over);
        on(Mouse.UP, up);
        on(Mouse.UP_OUTSIDE, up);
        view.onClick("turn", turn);
        for (const [side] of ALIGN) view.onClick(side, align(side));
        view.onClick("back", act(async () => (work.busy ? stop() : await undo())));
        view.onClick("read", act(whole));
      },
      draw(view) {
        sheet(view);
        // The layer for the mouse lies over the sheet, so it makes way for the button.
        view.show("touch", Boolean(map));
        const some = pickedItems().length;
        const can = rights() && !work.busy;
        const enable = (name, on) => (view.find(name).blend = on ? 1 : 0.4);
        enable("turn", can && some);
        for (const [side] of ALIGN) enable(side, can && some > 1);
        view.write("back", work.busy ? "Stop" : "Undo");
        enable("back", work.busy || (can && Boolean(lastOf())));
        view.write("words", words());
      },
    },
  },
  head: () => ["Top view", ready() ? `${roomName()}, ${count(room.floor.size)} furni${rights() ? "" : ", you can only look"}` : ""],
  watch: [state, work, journal, ext.game],
  command: ":plan2d",
});
