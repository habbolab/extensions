const ext = oc.extension();
const { xml, INK, work, stop, WALL, roomId, roomName, rights, onVisit, cut } = ext.parts;
const { readPlace, writePlace, move, nearer, inSight, depthOf, vector, items, draft, plan, putBack, boxOf, wallChanged } = ext.parts;
const { isNote, many, mayMove, undo, lastStep, sendDraft, undoLast, arrange, SHAPES } = ext.parts;
const { label, field, action } = xml;

const LIST = 170;
const FRONT = 60;
const STEPS = [["1", "1 step"], ["5", "5 steps"], ["10", "10 steps"]];
const SIDES = [["l", "Left wall"], ["r", "Right wall"]];

const state = ext.state({ find: "", last: 0, copied: "" });
const saved = ext.state({ step: "1", shape: "row", across: "4", down: "4", columns: "4", slant: true }, { persist: "lineup" });
const picked = ext.state({ ids: [] });

const here = () => (roomId() ? `${many(items().length, "wall item")} in ${roomName()}` : "No room");
const chosen = () => {
  const all = new Map(items().map((item) => [item.id, item]));
  return picked.ids.map((id) => all.get(id)).filter(Boolean);
};
const movable = () => chosen().filter((item) => item.shown && mayMove(item));
const last = () => {
  const list = chosen();
  return list.find(({ id }) => id === state.last) ?? list.at(-1);
};
const toggle = (id) => {
  picked.ids = picked.ids.includes(id) ? picked.ids.filter((each) => each !== id) : [...picked.ids, id];
  state.last = id;
};
const change = (run) => {
  if (work.busy) return;
  for (const item of movable()) plan(item.id, run(item));
  wallChanged();
};

// Pictures of furni come from the client, some of them a moment later.
const drawn = new Map();
const pictureOf = (view, type, data) => {
  const key = `${type} ${data}`;
  if (!drawn.has(key)) {
    const keep = (bitmap) => {
      drawn.set(key, bitmap);
      view.render();
    };
    drawn.set(key, null);
    const image = ext.game.engine.getWallItemImage(type, vector({ x: 180, y: 0, z: 0 }), 64, { imageReady: (id, bitmap) => bitmap && keep(bitmap), imageFailed: () => {} }, 0, data);
    if (image?.data && !drawn.get(key)) drawn.set(key, image.data);
  }
  return drawn.get(key);
};
const painted = new WeakMap();
const paint = (view, name, bitmap) => {
  const frame = view.find(name);
  frame.visible = Boolean(bitmap);
  // The client throws a picture away when another takes its place, and this one is kept for later.
  if (bitmap && painted.get(frame) !== bitmap) frame.bitmap = bitmap.clone();
  if (bitmap) painted.set(frame, bitmap);
};
// The card while something is sent, or null.
const busyCard = () => work.busy && { title: work.title, from: roomName(), status: work.total ? `${work.done} of ${work.total}` : "", counts: work.problems.at(-1)?.why ?? "", buttons: [null, ["Stop", stop]] };
const report = () => (work.failed || work.problems.length ? `${work.note}${work.problems.length ? `, ${work.problems.length} refused` : ""}` : "");
const tone = () => (work.failed || work.problems.length ? INK.red : INK.green);
const buttons = () => [draft.size && ["Place", sendDraft], draft.size && ["Put back", () => putBack()], lastStep() && ["Undo", undoLast]].filter(Boolean);
const planned = () => (draft.size ? `${many(draft.size, "item")} not placed yet` : report());

// Parts next to each other, on as many rows as they need: [width, (x, y) => layout]
const GAP = 6;
const flow = (w, y, high, parts) => {
  let [x, top, made] = [0, y, ""];
  for (const [wide, part] of parts) {
    if (x && x + wide > w) [x, top] = [0, top + high];
    made += part(x, top);
    x += wide + GAP;
  }
  return [made, top + high];
};
const pressed = (wide, name, caption) => [wide, (x, y) => action(x, y, wide, name, caption)];
const arrows = (page) => ["Left", "Right", "Up", "Down"].map((name) => pressed(60, `${page}_${name.toLowerCase()}`, name));
const itemTools = (w) => {
  const [first, below] = flow(w, 0, 32, [...arrows("item_go"), [92, (x, y) => xml.menu(x, y, 92, "step")], pressed(102, "copy", "Copy place"), pressed(108, "paste", "Paste place")]);
  const places = ["Tile x", "Tile y", "Right", "Down"].map((name, at) => [92, (x, y) => label(x + 2, y + 3, 40, 17, name, "", { tint: INK.small }) + field(x + 44, y, 48, `at_${FIELDS[at]}`)]);
  const [second, end] = flow(w, below, 32, [...places, [106, (x, y) => xml.menu(x, y, 106, "side")], pressed(72, "set", "Set")]);
  return [first + second, end - 6];
};
const ARROWS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

const inFront = (item) => {
  const depths = items().filter(({ id, shown }) => id !== item.id && shown).map(({ shown }) => depthOf(shown));
  const nearest = Math.min(...depths);
  let tiles = 0;
  while (tiles < FRONT && depthOf(nearer(item.shown, tiles)) >= nearest) tiles++;
  return nearer(item.shown, tiles);
};
const FIELDS = ["x", "y", "left", "down"];
const typedPlace = (view) => {
  const numbers = FIELDS.map((name) => view.valueOf(`at_${name}`).trim());
  return numbers.every((text) => /^-?\d{1,5}$/.test(text)) ? { ...Object.fromEntries(FIELDS.map((name, at) => [name, Number(numbers[at])])), side: state.side } : null;
};
async function copyPlace() {
  state.copied = writePlace(last().shown);
  await navigator.clipboard.writeText(state.copied).catch(() => {});
  ext.ui.toast(`Copied ${state.copied}`);
}

const itemsPage = {
  xml: (w, h) => {
    const [tools, high] = itemTools(w);
    return xml.about(0, 0, w, "item") +
    field(0, 138, w - 218, "find", "Search") + action(w - 210, 138, 66, "pick_all", "All") + action(w - 138, 138, 66, "pick_none", "None") + action(w - 66, 138, 66, "front", "To front") +
    xml.table(0, LIST, w, h - LIST - high - 8, "wall") + xml.container(0, h - high, w, high, "item_tools", tools);
  },
  setUp(view) {
    view.typed("find", (text) => (state.find = text.toLowerCase()));
    view.table("wall", [
      ["Item", ({ name }) => name, 0.36],
      ["Owner", ({ owner }) => owner, 0.22],
      ["Place", ({ shown }) => (shown ? writePlace(shown) : ""), 0.42],
    ], ({ id }) => id, ({ id }) => toggle(id));
    view.menu("step", STEPS, saved.ref("step"));
    view.menu("side", SIDES, state.ref("side"));
    for (const name of FIELDS) view.typed(`at_${name}`);
    for (const [name, [across, down]] of Object.entries(ARROWS)) view.onClick(`item_go_${name}`, () => change(({ shown }) => inSight(move(shown, across * saved.step, down * saved.step))));
    view.onClick("pick_all", () => (picked.ids = [...new Set([...picked.ids, ...found().map(({ id }) => id)])]));
    view.onClick("pick_none", () => (picked.ids = []));
    view.onClick("front", () => change(inFront));
    view.onClick("copy", () => last()?.shown && copyPlace());
    view.onClick("paste", () => {
      const place = readPlace(state.copied);
      if (place) change(() => place);
    });
    view.onClick("set", () => {
      const place = typedPlace(view);
      if (place) change(() => place);
      else ext.ui.toast("Type whole numbers");
    });
    shownAt = "";
  },
  draw(view) {
    const item = last();
    const list = chosen();
    const allowed = movable().length;
    const free = list.length && allowed === list.length;
    view.card("item", busyCard() || {
      title: list.length > 1 ? `${list.length} items` : (item?.name ?? "Nothing picked"),
      from: item ? (list.length > 1 ? list.map(({ name }) => name).join(", ") : `Of ${item.owner || "somebody"}`) : here(),
      status: list.length && !free ? "You can not move this here" : planned(),
      tone: list.length && !free ? INK.red : draft.size ? INK.amber : tone(),
      counts: item?.shown ? writePlace(item.shown) : "",
      line: state.copied && `Copied ${state.copied}`,
      buttons: buttons(),
    });
    paint(view, "item_picture", item && pictureOf(view, item.type, item.data));
    view.tables.wall.show(found());
    mark(view.tables.wall);
    const at = item?.shown ? `${item.id} ${writePlace(item.shown)}` : "";
    if (at !== shownAt) {
      shownAt = at;
      for (const name of FIELDS) view.fill(`at_${name}`, item?.shown ? String(item.shown[name]) : "");
      if (item?.shown) state.side = item.shown.side;
    }
  },
};
let shownAt = "";
const found = () => items().filter(({ name, owner }) => `${name} ${owner}`.toLowerCase().includes(state.find));
// The client's table has one chosen row. Here every picked one is shown that way.
const mark = ({ view }) => {
  const ids = new Set(picked.ids.map(String));
  for (const row of view._rowModels) if (row.selected !== ids.has(row.object.identifier)) row.selected = ids.has(row.object.identifier);
};

const numberOf = (text, least, most) => Math.min(most, Math.max(least, Math.round(Number(text)) || 0));
const lineUp = () => {
  const list = movable();
  if (list.length < 2 || work.busy) return;
  const places = arrange(list.map(({ id, place }) => ({ place, box: boxOf(id) })), { shape: saved.shape, across: numberOf(saved.across, -200, 200), down: numberOf(saved.down, -200, 200), columns: numberOf(saved.columns, 1, 50), slant: saved.slant });
  list.forEach(({ id }, at) => plan(id, inSight(places[at])));
  wallChanged();
};
const number = (x, y, w, caption, name) => xml.heading(x, y, caption) + field(x, y + 20, w, name);
const typedNumber = (view, name, ref) => {
  view.fill(name, String(ref.get()));
  view.typed(name, (text) => ref.set(text));
};
const linePage = {
  xml: (w, h) => {
    const [tools, below] = flow(w, 138, 52, [
      [142, (x, y) => xml.heading(x, y, "Shape") + xml.menu(x, y + 20, 142, "shape")],
      [60, (x, y) => number(x, y, 60, "Across", "across")],
      [60, (x, y) => number(x, y, 60, "Down", "down_gap")],
      [66, (x, y) => number(x, y, 66, "Columns", "columns")],
      [122, (x, y) => xml.checkbox(x + 4, y + 21, 118, "slant", "Along the wall")],
      [100, (x, y) => action(x, y + 20, 100, "preview", "Preview")],
    ]);
    return xml.about(0, 0, w, "line") + tools + xml.table(0, below + 4, w, h - below - 4, "order");
  },
  setUp(view) {
    view.menu("shape", SHAPES, saved.ref("shape"));
    typedNumber(view, "across", saved.ref("across"));
    typedNumber(view, "down_gap", saved.ref("down"));
    typedNumber(view, "columns", saved.ref("columns"));
    view.box("slant", saved.ref("slant"));
    view.onClick("preview", lineUp);
    view.table("order", [
      ["Item", ({ name }) => name, 0.32],
      ["From", ({ place }) => (place ? writePlace(place) : ""), 0.34],
      ["To", ({ id, shown }) => (draft.has(id) ? writePlace(shown) : ""), 0.34],
    ], ({ id }) => id);
  },
  draw(view) {
    const list = chosen();
    const item = list[0];
    view.card("line", busyCard() || {
      title: list.length ? many(list.length, "item") : "Nothing picked",
      from: item ? list.map(({ name }) => name).join(", ") : here(),
      status: planned(),
      tone: draft.size ? INK.amber : tone(),
      counts: list.length === 1 ? "Pick more items" : "",
      line: "",
      buttons: buttons(),
    });
    paint(view, "line_picture", item && pictureOf(view, item.type, item.data));
    view.tables.order.show(list);
  },
};
let lined = "";
saved.watch(() => {
  const now = JSON.stringify([saved.shape, saved.across, saved.down, saved.columns, saved.slant]);
  if (now !== lined && lined && draft.size) lineUp();
  lined = now;
});

onVisit((named) => {
  if (!named) Object.assign(picked, { ids: [] });
});

Object.assign(ext.parts, { itemsPage, linePage, wallState: state, wallSaved: saved, picked, togglePicked: toggle, lastPicked: last, pictureOf, paint, busyCard, report, reportTone: tone, number, typedNumber, numberOf, SIDES, STEPS, ARROWS, arrows, flow, pressed, wallHere: here });
