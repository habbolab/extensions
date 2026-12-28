const ext = oc.extension();
const { View, xml, INK, search, paint, SAVES, editor, pan, saved, past, planNow, room, shut, centre, replace, change, undo, hold, release, move, hover, drop, pick, picked, turn, raise, remove, use, floorTile, paintFloor, save, exportFile, toRoomTools, pickFile, copyRoom, newPlan, tileCount, titleOf } = ext.parts;
const { node, action, menu, well, field, table, checkbox, line } = xml;

const SIDE = 220;
const GAP = 8;
const BAR = 32;
const EVERY = 100;
const SLIP = 4;
const ZOOMS = [[0, "Zoom auto"], [0.5, "Zoom 50%"], [1, "Zoom 100%"], [2, "Zoom 200%"]];
const MODES = [["add", "Lay floor"], ["erase", "Take floor"], ["door", "Set door"]];
const HEIGHTS = Array.from({ length: 10 }, (_, at) => [at, `Height ${at}`]);
const SIZES = [[0, "New room"], [6, "New 6 x 6"], [10, "New 10 x 10"], [16, "New 16 x 16"], [24, "New 24 x 24"]];
const PAPERS = [["wall", "Wallpaper", "wallRasterizer", "wallpaper"], ["floor", "Floor", "floorRasterizer", "floor"], ["landscape", "Landscape", "landscapeRasterizer", "landscape"]];
const ACTIONS = [["turn", "Turn", () => turn()], ["up", "Up", () => raise(0.25)], ["down", "Down", () => raise(-0.25)], ["move", "Move", move], ["use", "Use", use], ["remove", "Remove", remove]];
const state = ext.state({ find: "", found: null, kind: "wall", name: "", plan: "" });

const many = (count) => `${count.toLocaleString("en")} furni`;
const titleFor = (item) => (item.name === "poster" ? ext.ui.windowManager.localization.getLocalization(`poster_${item.state ?? item.poster}_name`, "Poster") : titleOf(item.name, item.wall));
const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    ext.ui.toast(error.message);
  }
}, "a button");

// The room is drawn on the right of every page, under what can be done with a furni.
const stage = (w, h, page) => {
  const [x, wide] = [SIDE + GAP, w - SIDE - GAP];
  const step = Math.floor((wide + 4) / ACTIONS.length);
  const [inner, high] = [wide - 12, h - BAR - 12];
  return (
    ACTIONS.map(([name, caption], at) => action(x + at * step, 0, step - 4, `${page}_${name}`, caption)).join("") +
    well(x, BAR, wide, h - BAR, `${page}_well`,
      node("display_object_wrapper", { x: 6, y: 6, width: inner, height: high, params: 16, style: 0, name: `${page}_room` }) +
        xml.label(6, high / 2 - 3, inner, 17, "", `${page}_empty`, { tint: INK.grey, align: "center" }) +
        node("region", { x: 6, y: 6, width: inner, height: high, params: 17, style: 0, name: `${page}_touch`, treshold: 0 })) +
    action(0, h - 28, 54, `${page}_undo`, "Undo", "", 28) + menu(58, h - 26, 102, `${page}_zoom`) + action(164, h - 28, SIDE - 164, `${page}_centre`, "Centre", "", 28)
  );
};

// A press that moves is a drag of the view; with a floor tool it draws a rectangle.
function listen(view, page) {
  const Mouse = oc.class("WindowMouseEvent");
  const on = (type, run) => view.find(`${page}_touch`).addEventListener(type, ext.guard(run, "the sandbox"));
  let press = null;
  on(Mouse.DOWN, ({ localX, localY }) => (press = { x: localX, y: localY, from: { ...pan }, tile: page === "build" ? floorTile(localX, localY) : null, moved: false }));
  on(Mouse.MOVE, ({ localX, localY }) => {
    if (!press) return void (editor.held && hover(localX, localY));
    const [x, y] = [localX - press.x, localY - press.y];
    press.moved ||= Math.hypot(x, y) > SLIP;
    if (press.moved && !press.tile) Object.assign(pan, { x: press.from.x + x, y: press.from.y + y });
  });
  on(Mouse.UP, ({ localX, localY }) => {
    if (!press) return;
    const { tile, moved } = press;
    press = null;
    if (tile) paintFloor(tile, floorTile(localX, localY));
    else if (!moved) editor.held ? drop(localX, localY) : pick(localX, localY);
  });
  on(Mouse.UP_OUTSIDE, () => (press = null));
  on(Mouse.WHEEL, (event) => {
    const at = ZOOMS.findIndex(([zoom]) => zoom === editor.zoom);
    editor.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, at + Math.sign(event.delta)))][0];
    event.preventDefault?.();
  });
}
function setUpStage(view, page) {
  view.menu(`${page}_zoom`, ZOOMS, editor.ref("zoom"));
  view.onClick(`${page}_undo`, act(undo));
  view.onClick(`${page}_centre`, centre);
  for (const [name, , run] of ACTIONS) view.onClick(`${page}_${name}`, act(run));
  listen(view, page);
}
function drawStage(view, page) {
  const item = picked();
  for (const [name] of ACTIONS) view.show(`${page}_${name}`, name === "turn" ? Boolean(editor.held ?? item) && !(editor.held ?? item).wall : Boolean(item) && !editor.held && !(item.wall && (name === "up" || name === "down")));
  view.show(`${page}_undo`, past.size > 0);
}

const pages = {};
const page = (id, side, setUp, draw) =>
  (pages[id] = {
    xml: (w, h) => side(h - BAR - GAP + 2) + stage(w, h, id),
    setUp(view) {
      setUpStage(view, id);
      setUp(view);
    },
    draw(view) {
      drawStage(view, id);
      draw(view);
    },
  });

const PICTURE = 114;
page("furni",
  (h) => {
    const card = h - PICTURE - 56;
    return field(0, 0, SIDE, "find", "Search") + table(0, BAR, SIDE, card - BAR - GAP, "found") +
      xml.card(0, card, SIDE, PICTURE, "furni_card", xml.picture(45, 4, 130, 106, "furni_picture")) +
      line(0, h - 50, SIDE, "furni_name", { ink: INK.text, bold: true }) + action(0, h - 28, SIDE, "place", "Place", "green", 28);
  },
  (view) => {
    view.table("found", [["Furni", (item) => item.title, 0.74], ["On", (item) => (item.wall ? "Wall" : "Floor"), 0.26]], (item) => item.key, (item) => {
      state.found = item;
      hold(item);
    });
    view.typed("find", (words) => (state.find = words));
    view.onClick("place", act(() => (editor.held ? release() : state.found && hold(state.found))));
  },
  function (view) {
    if (state.find !== this.find || !this.rows?.length) [this.find, this.rows] = [state.find, search(state.find)];
    const item = state.found;
    view.tables.found.show(this.rows, this.rows.find((each) => each.key === item?.key));
    const chosen = picked();
    view.write("furni_name", editor.held ? `${editor.tool === "move" ? "Moving" : "Placing"} ${titleFor(editor.held)}` : chosen ? titleFor(chosen) : item?.title ?? "No furni picked", SIDE - 4);
    view.write("place", editor.held ? "Stop" : "Place");
    view.show("place", Boolean(editor.held || item));
    // The picture of a poster comes out the same for all of them.
    paint(view, "furni_picture", item?.name === "poster" ? null : item);
  });

page("build",
  () => menu(0, 0, SIDE, "mode") + menu(0, 32, SIDE, "height") + checkbox(0, 66, SIDE, "hidden", "Walls hidden") +
    menu(0, 100, SIDE, "size") + action(0, 132, SIDE, "copy_room", "Copy the room I am in", "", 28) + action(0, 166, SIDE, "clear", "Take all furni out", "red", 28) +
    line(0, 202, SIDE, "tiles", { ink: INK.grey }),
  (view) => {
    view.menu("mode", MODES, editor.ref("mode"));
    view.menu("height", HEIGHTS, editor.ref("height"));
    view.menu("size", SIZES, {
      get: () => 0,
      set: act(async (size) => {
        if (size && (await ext.ui.confirm(`Start a new room of ${size} x ${size}? What is in the sandbox now goes; Undo brings it back.`, { yes: "New room" }))) replace(newPlan(size, size));
        view.render();
      }),
    });
    view.box("hidden", { get: () => planNow().hidden, set: (hidden) => change({ hidden }) });
    view.onClick("copy_room", act(async () => {
      if (!planNow().items.length || (await ext.ui.confirm("Put the room you are in into the sandbox? What is in it now goes; Undo brings it back.", { yes: "Copy" }))) copyRoom();
    }));
    view.onClick("clear", act(() => change({ items: [] })));
  },
  (view) => {
    view.show("height", editor.mode === "add");
    view.show("copy_room", Boolean(ext.game.room));
    view.show("clear", planNow().items.length > 0);
    view.write("tiles", `${tileCount(planNow().map)} tiles`);
  });

const rasterizer = (name) => room() && ext.game.engine.getObjectRoom(ext.parts.ROOM)?.getVisualization()?._roomVisualizationData?.[name];
const papers = {};
function papersOf(kind) {
  const [, , name, product] = PAPERS.find(([id]) => id === kind);
  const ids = papers[kind] ?? rasterizer(name)?._planes.getKeys().filter((id) => /^\d/.test(id) && id !== "99999") ?? [];
  if (ids.length) papers[kind] = ids;
  const [, label] = PAPERS.find(([each]) => each === kind);
  return ids.map((id) => {
    // Most papers have no name of their own, so the number is always there.
    const found = ext.game.engine.sessionDataManager?.getProductData(`${product}_single_${id}`)?.name;
    return { id, title: `${found && !found.includes("_") ? found : label} ${id}` };
  });
}
const KEYS = { wall: "wall", floor: "floor", landscape: "landscape" };
page("paint",
  (h) => menu(0, 0, SIDE, "kind") + table(0, BAR, SIDE, h - BAR + GAP, "papers"),
  (view) => {
    view.menu("kind", PAPERS.map(([id, name]) => [id, name]), state.ref("kind"));
    view.table("papers", [["Paper", (row) => row.title, 1]], (row) => `${state.kind} ${row.id}`, (row) => {
      if (planNow()[KEYS[state.kind]] !== row.id) change({ [KEYS[state.kind]]: row.id });
    });
  },
  (view) => {
    const rows = papersOf(state.kind);
    view.tables.papers.show(rows, rows.find((row) => row.id === planNow()[KEYS[state.kind]]));
  });

const chosenPlan = () => saved.find((each) => each.name === state.plan);
page("saved",
  (h) => field(0, 0, SIDE, "name", "Name") + action(0, BAR, SIDE, "save", "Save", "green", 28) +
    table(0, BAR + 36, SIDE, h - BAR - 36 - 96, "plans") +
    action(0, h - 88, 106, "load", "Open", "", 28) + action(114, h - 88, 106, "delete", "Delete", "red", 28) +
    action(0, h - 54, SIDE, "to_tools", "To Super Room Tools", "", 28) +
    action(0, h - 20, 106, "export", "Export", "", 28) + action(114, h - 20, 106, "file", "Open file", "", 28),
  (view) => {
    view.typed("name", (words) => (state.name = words));
    view.table("plans", [["Sandbox", (row) => row.name, 0.7], ["Furni", (row) => row.plan.items.length, 0.3]], (row) => row.name, (row) => {
      state.plan = row.name;
      state.name = row.name;
      view.fill("name", row.name);
      view.show("name_hint", false);
    });
    view.onClick("save", act(() => {
      save(state.name);
      state.plan = state.name.trim().slice(0, 40);
      ext.ui.toast("Saved");
    }));
    view.onClick("load", act(async () => {
      const found = chosenPlan();
      if (found && (await ext.ui.confirm(`Open ${found.name}? What is in the sandbox now goes; Undo brings it back.`, { yes: "Open" }))) replace(structuredClone(found.plan));
    }));
    view.onClick("delete", act(async () => {
      const found = chosenPlan();
      if (found && (await ext.ui.confirm(`Delete ${found.name}?`, { yes: "Delete" }))) saved.remove(found);
    }));
    view.onClick("to_tools", act(async () => {
      await toRoomTools(state.name);
      ext.ui.toast("In the rooms of Super Room Tools");
    }));
    view.onClick("export", act(() => exportFile(state.name)));
    view.onClick("file", pickFile);
  },
  (view) => {
    view.tables.plans.show([...saved], chosenPlan());
    view.show("load", Boolean(chosenPlan()));
    view.show("delete", Boolean(chosenPlan()));
    view.show("export", SAVES);
  });

let timer = null;
let element = null;
// Ten times a second the room is brought up to date while the window is open.
function tick() {
  if (!view.isOpen) return close();
  const { page } = view.state;
  element = view.find(`${page}_room`);
  if (!element) return;
  const drawn = room();
  element.visible = Boolean(drawn);
  view.show(`${page}_empty`, !drawn);
  view.write(`${page}_empty`, tileCount(planNow().map) ? "Not ready yet" : "No floor");
  if (!drawn) return;
  drawn.update(element.width, element.height, { zoom: editor.zoom, pan });
  if (element.getDisplayObject() !== drawn.picture) {
    drawn.picture.parent?.removeChild(drawn.picture);
    element.setDisplayObject(drawn.picture);
  }
}
function close() {
  timer?.();
  timer = null;
  release();
  shut();
}
function start() {
  tick();
  timer ??= ext.setInterval(tick, EVERY);
}
ext.own(close);

const view = new View({
  id: "sandbox",
  title: "Sandbox",
  width: 1600,
  height: 1200,
  sections: [["furni", "Furni"], ["build", "Room"], ["paint", "Paint"], ["saved", "Saved"]],
  pages,
  head: () => ["Sandbox", `Only on your screen. ${many(planNow().items.length)}`],
  watch: [editor, state, saved],
  command: ":sandbox",
  onOpen: start,
});
view.redraw = () => view.render();
ext.parts.view = view;
