const ext = oc.extension();
const { xml, INK, PARTS, NAMES, readFigure, writeFigure, setOf, setsOf, coloursOf, layersOf, problemOf, trying, tryOn, stopTrying } = ext.parts;
const { node, variable, background, container, label, action, menu, well } = xml;

const TOP = xml.CARD + 8;
const CELL = 50;
const GAP = 2;
const DOT = 17;
const state = ext.state({ type: "hr", gender: "M", layer: 0, sheet: 0, draft: "" });

const icon = (x, y, w, h, asset, tag) =>
  node("static_bitmap", { x, y, width: w, height: h, params: 16, style: 100, name: tag.toLowerCase(), tags: tag }, "", variable("asset_uri", asset, "String") + variable("pivot_point", "center", "String") + variable("stretched_x", "false", "Boolean") + variable("stretched_y", "false", "Boolean"));
const cell = (x, y, name) =>
  node("region", { x, y, width: CELL, height: CELL, params: 17, style: 0, name, treshold: 0 },
    background(0, 0, CELL, CELL, "ff222222", `${name}_on`, "", { visible: "false" }) + background(1, 1, CELL - 2, CELL - 2, "ffffffff", "") +
    node("bitmap", { x: 0, y: 0, width: CELL, height: CELL, params: 16, style: 0, name: "bitmap", tags: "BITMAP" }) + icon(CELL - 13, CELL - 12, 10, 9, "icons_hc_icon_small", "CLUB_ICON") + icon(2, CELL - 22, 17, 20, "icons_wearable", "SELLABLE_ICON"));
const dot = (x, y, name) =>
  node("region", { x, y, width: DOT - 2, height: DOT - 2, params: 17, style: 0, name, treshold: 0 },
    background(0, 0, DOT - 2, DOT - 2, "ff222222", `${name}_on`, "", { visible: "false" }) + background(1, 1, DOT - 4, DOT - 4, "ffa1a19b", "", background(1, 1, DOT - 6, DOT - 6, "ffffffff", `${name}_fill`)));

// The thumbnails are those of the client's own wardrobe. They are drawn when the clothing has come in.
const models = () => ({ controller: { manager: { avatarRenderManager_: ext.ui.windowManager.avatarRenderer, windowManager: ext.ui.windowManager } } });
const drawn = new Map();
function drawThumb(window, name, set, colours) {
  const key = `${set?.type} ${set?.id} ${colours.map((colour) => colour?.id)}`;
  const before = drawn.get(name);
  if (before?.key === key && before.window === window) return;
  if (before) before.item._window = null;
  const item = new (oc.class("AvatarEditorGridPartItem"))(window, models(), set, colours, Boolean(set) && set.type !== "hd");
  const none = set ? null : ext.ui.windowManager.assets.getAssetByName("avatar_editor_generic_remove_selection")?.content;
  if (none) item.iconImage = none;
  drawn.set(name, { key, window, item });
}

function wearPart(type, set, gender) {
  const parts = readFigure(state.draft);
  if (!set) delete parts[type];
  else {
    const colours = parts[type]?.slice(1) ?? [];
    const first = coloursOf(type)[0]?.id ?? 0;
    parts[type] = [set.id, ...Array.from({ length: layersOf(set) }, (_, layer) => colours[layer] ?? colours[0] ?? first)];
  }
  tryOn((state.draft = writeFigure(parts)), gender);
}
function paintPart(type, layer, id) {
  const parts = readFigure(state.draft);
  if (!parts[type]) return;
  parts[type][layer + 1] = id;
  tryOn((state.draft = writeFigure(parts)), state.gender);
}

const clothesPage = {
  xml(w, h, top) {
    const columns = Math.floor((w - 6) / (CELL + GAP));
    const dots = Math.floor((w - 6) / DOT);
    const dotRows = Math.ceil(96 / dots);
    const wellHeight = h - TOP - 32 - dotRows * DOT - 6;
    const rows = Math.floor((wellHeight - 6) / (CELL + GAP));
    Object.assign(this, { size: columns * rows, dots: dots * dotRows });
    const [left, above] = [Math.floor((w - columns * (CELL + GAP) + GAP) / 2), Math.floor((wellHeight - rows * (CELL + GAP) + GAP) / 2)];
    return top(w) + menu(0, TOP, 104, "type") + menu(110, TOP, 64, "gender") + menu(180, TOP, 86, "layer") +
      action(w - 108, TOP - 1, 24, "try_less", "<") + label(w - 80, TOP + 4, 52, 17, "", "try_sheet", { tint: INK.text, align: "center" }) + action(w - 24, TOP - 1, 24, "try_more", ">") +
      well(0, TOP + 32, w, wellHeight, "clothes", Array.from({ length: this.size }, (_, at) => cell(left + (at % columns) * (CELL + GAP), above + Math.floor(at / columns) * (CELL + GAP), `part_${at}`)).join("")) +
      container(0, h - dotRows * DOT, w, dotRows * DOT, "dots", Array.from({ length: this.dots }, (_, at) => dot(Math.floor((w - dots * DOT + 2) / 2) + (at % dots) * DOT, Math.floor(at / dots) * DOT, `dot_${at}`)).join(""));
  },
  setUp(view) {
    view.menu("type", PARTS, { get: () => state.type, set: (type) => Object.assign(state, { type, sheet: 0, layer: 0 }) });
    view.menu("gender", [["M", "Boy"], ["F", "Girl"]], { get: () => state.gender, set: (gender) => Object.assign(state, { gender, sheet: 0 }) });
    view.menu("layer", () => Array.from({ length: this.layers() }, (_, layer) => [layer, `Colour ${layer + 1}`]), state.ref("layer"));
    const turn = (by) => (state.sheet = Math.max(0, Math.min(this.sheets() - 1, state.sheet + by)));
    view.onClick("try_less", () => turn(-1));
    view.onClick("try_more", () => turn(1));
    for (let at = 0; at < this.size; at++) view.onClick(`part_${at}`, () => at in this.shown && wearPart(state.type, this.shown[at], state.gender));
    for (let at = 0; at < this.dots; at++) view.onClick(`dot_${at}`, () => this.colours[at] && paintPart(state.type, state.layer, this.colours[at].id));
  },
  layers() {
    const [id] = readFigure(state.draft)[state.type] ?? [];
    return Math.min(3, layersOf(setOf(state.type, id)));
  },
  // The first box takes a part away, where the client allows that.
  all() {
    const set = setsOf(state.type, state.gender);
    return ["hd", "ch", "lg"].includes(state.type) ? set : [null, ...set];
  },
  sheets() {
    return Math.max(1, Math.ceil(this.all().length / this.size));
  },
  draw(view) {
    const { type, sheet } = state;
    const part = readFigure(state.draft)[type];
    if (state.layer >= this.layers()) state.layer = 0;
    this.shown = this.all().slice(sheet * this.size, (sheet + 1) * this.size);
    this.colours = coloursOf(type);
    view.write("try_sheet", `${sheet + 1} of ${this.sheets()}`);
    const worn = (part?.slice(1) ?? []).map((id) => this.colours.find((colour) => colour.id === id) ?? null);
    for (let at = 0; at < this.size; at++) {
      const set = this.shown[at];
      view.show(`part_${at}`, set !== undefined);
      if (set === undefined) continue;
      drawThumb(view.find(`part_${at}`), at, set, worn);
      view.show(`part_${at}_on`, (set?.id ?? 0) === (part?.[0] ?? 0));
    }
    for (let at = 0; at < this.dots; at++) {
      const colour = this.colours[at];
      view.show(`dot_${at}`, Boolean(colour) && Boolean(part));
      if (!colour) continue;
      const fill = view.find(`dot_${at}_fill`);
      const wanted = (0xff000000 | colour.rgb) >>> 0;
      if (fill.color !== wanted) fill.color = wanted;
      view.show(`dot_${at}_on`, part?.[state.layer + 1] === colour.id);
    }
  },
  about() {
    const part = readFigure(state.draft)[state.type];
    if (!part) return `No ${NAMES[state.type].toLowerCase()}`;
    const problem = problemOf(state.type, part, state.gender);
    return `${NAMES[state.type]} ${part[0]}${problem ? `, ${problem === "club" ? "for club members" : problem}` : ""}`;
  },
};

ext.parts = { ...ext.parts, draft: state, clothesPage, stopTrying, trying };
