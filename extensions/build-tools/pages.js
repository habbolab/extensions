const ext = oc.extension();
const { xml, INK, work, pause, stop, room, roomName, rights, titleOf, readInventory, inventory, asking, askItem, count, move, undo, lastOf, lift, goalOf, topOf, stackAt, heightOf, furni, colourOf, choices, stack, groups, clear, cutDown, cutFloor, floorBack, canFloorBack, mayCut, floorText, floorPicture, Stopped } = ext.parts;
const { about, heading, menu, field, action, table, well, background, picture, CARD } = xml;

const ROWS = 300;
const PAPER = [130, 106];
const options = ext.state({ what: "tile", turn: 0, mirror: "", heights: "keep", spread: "tile", pile: "top", from: "club", dir: 0, owners: "all", nudge: 0.1, around: 0 }, { persist: true });
const state = ext.state({ furni: "", kind: "", picked: 0, find: "", search: "", ended: "" });
const MENUS = {
  what: [["tile", "One tile"], ["area", "An area"], ["many", "Tile after tile"]],
  turn: [[0, "Not turned"], [1, "90 degrees"], [2, "180 degrees"], [3, "270 degrees"]],
  mirror: [["", "Not mirrored"], ["x", "Left to right"], ["y", "Front to back"]],
  heights: [["keep", "Keep heights"], ["one", "One height"], ["add", "Add"]],
  spread: [["tile", "One tile"], ["area", "An area"]],
  pile: [["top", "On each other"], ["step", "Fixed step"]],
  from: [["club", "Builders Club"], ["own", "My furni"]],
  dir: [[0, "Back right"], [2, "Front right"], [4, "Front left"], [6, "Back left"]],
  owners: [["all", "Of everybody"], ["mine", "Yours"], ["others", "Of others"]],
  nudge: [0.01, 0.05, 0.1, 0.25, 0.5, 1].map((step) => [step, step.toFixed(2)]),
  around: [[0, "Only tiles in use"], [1, "1 tile around"], [2, "2 tiles around"], [3, "3 tiles around"]],
};
const high = (z) => (z ?? 0).toFixed(2);
const has = (word, ...texts) => texts.some((text) => String(text ?? "").toLowerCase().includes(word.trim().toLowerCase()));
const number = (view, name, usual = Number.NaN) => {
  const words = view.valueOf(name).trim().replace(",", ".");
  return words ? Number(words) : usual;
};

// Every button that does something. What went wrong is told, and a stop is not.
const doing = (what, task) => async () => {
  const { since } = work;
  state.ended = "";
  try {
    await task();
  } catch (error) {
    if (!(error instanceof Stopped)) {
      ext.ui.toast(String(error?.message ?? error));
      if (!(error instanceof Error)) ext.fail(error, what);
    }
  }
  state.ended = work.since === since ? "" : what;
};
const undoLast = (what) => doing(what, undo);

// Controls next to each other with a heading above them, on as many lines as they need.
const GAP = 8;
const flow = (y, w, parts) => {
  const lines = [[]];
  for (const part of parts) {
    const used = lines.at(-1).reduce((sum, [, , width]) => sum + width + GAP, 0);
    if (used && used + part[2] > w) lines.push([]);
    lines.at(-1).push(part);
  }
  let made = "";
  for (const line of lines) {
    const spare = Math.floor((w - line.reduce((sum, [, , width]) => sum + width, 0) - GAP * (line.length - 1)) / line.length);
    let x = 0;
    for (const [caption, name, width, draw] of line) {
      made += heading(x + 2, y, caption, `${name}_heading`) + draw(x, y + 18, width + spare, name);
      x += width + spare + GAP;
    }
    y += 50;
  }
  return [made, y];
};
const value = (x, y, w, name) => field(x, y, w, name);

const SIGHT = { angle: 90, full: 64, small: 32 };
const drawn = new Map();
// A furni as it looks in a room.
function furniPicture(view, { type, name = "", wall = false, dir = 2, map = colourOf(name) } = {}) {
  const { roomEngine } = ext.game.engine ?? {};
  const engine = roomEngine ?? ext.game.engine;
  const key = [wall, type, dir, map?.r, map?.g, map?.b, map?.state].join(" ");
  if (!type || drawn.has(key)) return drawn.get(key) ?? null;
  drawn.set(key, null);
  const colour = map?.r === undefined ? null : new (oc.class("MapStuffData"))(Object.entries({ state: "0", ...map }).reduce((all, [part, value]) => (all.add(part, String(value)), all), new (oc.class("HabboMap"))()));
  const facing = new (oc.class("Vector3d"))(wall ? SIGHT.angle : dir * 45);
  // What comes when its drawings have loaded is without its colour, so it is asked for again.
  const ask = (size) => {
    const ready = { imageReady: ext.guard(() => ask(size), "a picture of a furni"), imageFailed() {} };
    const { id, data } = (wall ? engine.getWallItemImage(type, facing, size, ready) : engine.getFurnitureImage(type, facing, size, ready, 0, null, -1, -1, colour)) ?? {};
    if (id !== 0 || !data?.width) return;
    if (size === SIGHT.full && (data.width > PAPER[0] || data.height > PAPER[1])) return ask(SIGHT.small);
    drawn.set(key, data);
    view.render();
  };
  ext.guard(ask, "a picture of a furni")(SIGHT.full);
  return drawn.get(key);
}

// The card on top of every page: what is going on, or else what the page is about.
function top(view, name, what, card) {
  const ended = state.ended === what;
  if (work.busy) card = { ...card, title: work.paused ? "Paused" : work.title, from: work.step, status: work.total ? `${count(Math.min(work.done, work.total))} of ${count(work.total)}` : "", tone: INK.green, counts: "", line: "", buttons: [null, [work.paused ? "Go on" : "Pause", () => pause(!work.paused)], ["Stop", stop]] };
  else if (!room.id) card = { title: "Not in a room" };
  else if (card.no) card = { ...card, status: card.no, tone: INK.amber, buttons: card.buttons?.filter((button) => button?.[2]) };
  else if (ended && (work.failed || work.problems.length || !card.status)) card = { ...card, status: work.problems.length && !work.failed ? `${count(work.problems.length)} not right` : work.note, tone: work.failed || work.problems.length ? INK.red : INK.green };
  view.card(name, { ...card, picture: card.bitmap ? "" : card.picture });
  const frame = view.find(`${name}_picture`);
  if (!card.bitmap) return;
  frame.visible = true;
  // A picture in a window is thrown away when another takes its place.
  if (view.pictures.get(`${name}_picture`) !== card.bitmap) frame.bitmap = card.bitmap.clone();
  view.pictures.set(`${name}_picture`, card.bitmap);
}
const noRights = () => (rights() ? "" : "You can only look");
const undoButton = (what) => (lastOf() ? ["Undo", undoLast(what)] : null);
const setMenus = (view, ...names) => names.forEach((name) => view.menu(name, MENUS[name], options.ref(name)));
const inHere = () => `${count(room.floor.size)} furni in this room`;

const moving = {
  xml(w, h) {
    const [rows, y] = flow(CARD + 8, w, [["What", "what", 118, menu], ["Turn", "turn", 118, menu], ["Mirror", "mirror", 118, menu], ["Heights", "heights", 118, menu], ["Height", "height", 60, value]]);
    return about(0, 0, w, "moving") + rows + table(0, y + 2, w, h - y - 2, "moved") + table(0, y + 2, w, h - y - 2, "wrong");
  },
  setUp(view) {
    setMenus(view, "what", "turn", "mirror", "heights");
    view.typed("height");
    const place = ({ x, y, z }) => `${x}, ${y}, ${high(z)}`;
    view.table("moved", [["Furni", ({ item }) => titleOf(item.name), 0.44], ["From", ({ item }) => place(item), 0.28], ["To", ({ to }) => place(to), 0.28]], ({ item }) => item.id);
    view.table("wrong", [["Furni", ({ what }) => what, 0.4], ["Tile", ({ where }) => where, 0.18], ["Not right", ({ why }) => why, 0.42]], ({ key }) => key);
  },
  draw(view) {
    const last = lastOf();
    const changed = last?.before ?? [];
    const wrong = work.problems.length > 0;
    for (const name of ["height_heading", "height"]) view.show(name, options.heights !== "keep");
    view.find("height").parent.visible = options.heights !== "keep";
    view.show("moved_well", !wrong);
    view.show("wrong_well", wrong);
    if (wrong) view.tables.wrong.show(work.problems);
    else view.tables.moved.show(changed.slice(0, ROWS).map((item, at) => ({ item, to: last.after[at] })));
    const go = doing("moving", () => move({ ...options, value: number(view, "height", options.heights === "one" ? Number.NaN : 0) }));
    top(view, "moving", "moving", {
      picture: plan("room", PAPER, room.map ? cutDown() : {}), title: MENUS.what.find(([each]) => each === options.what)[1], from: inHere(), no: noRights(),
      counts: last ? (last.placed ? `Last: ${count(last.placed.length)} placed` : `Last: ${count(changed.length)} furni changed`) : "",
      buttons: [["Move", go], undoButton("moving")],
    });
  },
};
const drawings = new Map();
// A plan of the floor is only drawn again when something in the room is somewhere else.
function plan(name, [width, height], shown = {}) {
  const key = [room.id, changes, width, height, shown.gone].join(" ");
  if (drawings.get(name)?.key !== key) drawings.set(name, { key, picture: room.map ? floorPicture(width, height, shown) : "" });
  return drawings.get(name).picture;
}
let changes = 0;
const changed = () => changes++;

let choice = { list: [] };
const list = () => {
  if (!choice.list.length) choice = { list: choices() };
  return choice.list;
};
const stacking = {
  xml(w, h) {
    const [rows, y] = flow(CARD + 8, w, [["Each tile", "amount", 56, value], ["Where", "spread", 86, menu], ["Use first", "from", 118, menu], ["Facing", "dir", 98, menu], ["Height", "pile", 112, menu], ["Step", "step", 50, value]]);
    return about(0, 0, w, "stacking") + rows + field(0, y + 2, w, "find", "Search") + table(0, y + 34, w, h - y - 34, "furni");
  },
  setUp(view) {
    setMenus(view, "spread", "pile", "dir", "from");
    view.typed("amount");
    view.typed("step");
    view.typed("find", (words) => (state.find = words));
    view.fill("amount", "1");
    view.fill("step", "1");
    view.table("furni", [["Furni", ({ title }) => title, 0.42], ["Size", ({ size }) => size, 0.14], ["Builders Club", ({ club }) => (club ? "yes" : "-"), 0.25], ["You have", ({ own }) => count(own), 0.19]], ({ name }) => name, ({ name }) => (state.furni = name));
    readInventory().catch(() => {}).then(() => {
      choice = { list: [] };
      view.render();
    });
  },
  draw(view) {
    const found = list().filter(({ title, name }) => has(state.find, title, name));
    const chosen = list().find(({ name }) => name === state.furni) ?? found[0];
    view.find("step").parent.visible = options.pile === "step";
    view.show("step_heading", options.pile === "step");
    view.tables.furni.show(found.slice(0, ROWS), chosen);
    const go = doing("stacking", async () => {
      await stack({ name: chosen?.name, amount: number(view, "amount"), where: options.spread, from: options.from, dir: options.dir, step: options.pile === "step" ? number(view, "step") : null });
      choice = { list: [] };
    });
    top(view, "stacking", "stacking", chosen ? {
      bitmap: furniPicture(view, { type: furni(chosen.name)?.id, name: chosen.name, dir: options.dir }), title: chosen.title, no: noRights(),
      from: `${chosen.size} tiles`, counts: `You have ${count(chosen.own)}`, line: chosen.club ? "In Builders Club" : "",
      buttons: [["Place", go], undoButton("stacking")],
    } : { title: inventory.ready ? "Nothing found" : "Reading your furni" });
  },
};

const picking = {
  xml: (w, h) =>
    about(0, 0, w, "picking") + field(0, CARD + 8, w - 266, "search", "Search") + menu(w - 258, CARD + 8, 126, "owners") + action(w - 124, CARD + 7, 124, "all_area", "All in an area", "", 26) + table(0, CARD + 40, w, h - CARD - 40, "kinds"),
  setUp(view) {
    setMenus(view, "owners");
    view.typed("search", (words) => (state.search = words));
    view.onClick("all_area", doing("picking", () => clear({ owners: options.owners, area: true })));
    view.table("kinds", [["Furni", ({ title }) => title, 0.5], ["Here", (each) => count(each.count), 0.18], ["Yours", ({ mine }) => count(mine), 0.16], ["On the", ({ wall }) => (wall ? "wall" : "floor"), 0.16]], ({ key }) => key, ({ key }) => (state.kind = key));
  },
  draw(view) {
    const found = groups(options.owners).filter(({ title, name }) => has(state.search, title, name));
    const chosen = found.find(({ key }) => key === state.kind) ?? found[0];
    view.tables.kinds.show(found, chosen);
    if (!chosen) return top(view, "picking", "picking", { title: "No furni" });
    const take = (area) => doing("picking", () => clear({ key: chosen.key, owners: options.owners, area }));
    top(view, "picking", "picking", {
      bitmap: furniPicture(view, chosen), title: chosen.title, no: noRights(), from: `${count(chosen.count)} in this room`, counts: `${count(chosen.mine)} yours, ${count(chosen.count - chosen.mine)} of others`,
      buttons: [["Pick up all", take(false)], chosen.wall ? null : ["In an area", take(true)]],
    });
  },
};

const heights = {
  xml: (w, h) => {
    const [rows, y] = flow(CARD + 8, w, [["Height", "level", 80, value], ["", "set", 70, (x, y, w, name) => action(x, y - 1, w, name, "Set", "", 26)], ["Step", "nudge", 80, menu], ["", "down", 60, (x, y, w, name) => action(x, y - 1, w, name, "Down", "", 26)], ["", "up", 60, (x, y, w, name) => action(x, y - 1, w, name, "Up", "", 26)]]);
    return about(0, 0, w, "level") + rows + table(0, y + 2, w, h - y - 2, "pile_here");
  },
  setUp(view) {
    setMenus(view, "nudge");
    view.typed("level");
    const by = (sign) => doing("heights", async () => {
      if (!room.floor.has(state.picked)) throw new Error("Pick a furni first");
      await lift(state.picked, goalOf(state.picked) + sign * options.nudge);
    });
    view.onClick("up", by(1));
    view.onClick("down", by(-1));
    view.onClick("set", doing("heights", async () => {
      if (!room.floor.has(state.picked)) throw new Error("Pick a furni first");
      await lift(state.picked, number(view, "level"));
    }));
    view.table("pile_here", [["Furni", ({ name }) => titleOf(name), 0.52], ["Height", ({ z }) => high(z), 0.24], ["Top", (item) => high(topOf(item)), 0.24]], ({ id }) => id, ({ id }) => pickFurni(view, id));
  },
  draw(view) {
    const item = room.floor.get(state.picked);
    const pile = item ? stackAt(item.x, item.y) : [];
    view.tables.pile_here.show(pile, item);
    const pick = ["Pick a furni", doing("", async () => pickFurni(view, (await askItem("Click a furni")).id)), true];
    if (item && view.shownLevel !== `${item.id} ${item.z}`) {
      view.shownLevel = `${item.id} ${item.z}`;
      view.fill("level", high(item.z));
    }
    top(view, "level", "heights", item ? {
      bitmap: furniPicture(view, item), title: titleOf(item.name), no: noRights(), from: `Tile ${item.x}, ${item.y}`, status: `Height ${high(item.z)}`,
      counts: `The stack is ${high(heightOf(item.x, item.y))} high`, line: pile.length > 1 ? `${count(pile.length)} furni on this tile` : "", buttons: [pick, undoButton("heights")],
    } : { title: "No furni", buttons: [pick, undoButton("heights")] });
  },
};
const pickFurni = (view, id) => {
  state.picked = id;
  view.render();
};

const flooring = {
  xml: (w, h) =>
    about(0, 0, w, "floor") + menu(0, CARD + 8, 170, "around") + action(w - 130, CARD + 7, 130, "copy_floor", "Copy as text", "", 26) + well(0, CARD + 40, w, h - CARD - 40, "plan_well", background(5, 5, w - 10, h - CARD - 50, "ffffffff", "", picture(0, 0, w - 10, h - CARD - 50, "plan"))),
  setUp(view) {
    setMenus(view, "around");
    view.onClick("copy_floor", doing("", async () => {
      if (!room.map) throw new Error("Go into a room first");
      await navigator.clipboard.writeText(floorText());
      ext.ui.toast("Copied");
    }));
  },
  draw(view) {
    const { map = "", used, tiles = 0, gone = 0 } = room.map ? cutDown(options.around) : {};
    view.image("plan", room.id ? plan("now", [view.w - 10, view.h - CARD - 50], { used, gone }) : "");
    const go = doing("floor", () => cutFloor(options.around));
    top(view, "floor", "floor", {
      picture: plan("after", PAPER, { map, used, gone }), title: roomName(), from: `${count(tiles)} tiles`, no: mayCut(), status: gone ? "" : "All tiles are in use", counts: gone ? `${count(tiles - gone)} stay, ${count(gone)} can go` : "",
      buttons: [gone ? ["Cut down", go] : null, canFloorBack() ? ["Put back", doing("floor", floorBack)] : null],
    });
  },
};

Object.assign(ext.parts, { options, state, changed, pages: { move: moving, stack: stacking, pickup: picking, heights, floor: flooring } });
