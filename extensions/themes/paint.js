const ext = oc.extension();
const { PARTS, PRESETS, parse, mix, readable } = ext.parts;

const BLUE = 0x418db0;
const WHITE = 0xffffff;
const TITLE = 30;
const FRAMES = new Set([35, 36, 37, 38]);
const CHROME = new Set([6, ...FRAMES, 120, 121, 122]);
const BUTTONS = new Set([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 93, 94, 102]);
// The blues of openclient's own banner and sections, with how much darker or lighter than the title bar each is.
const FILLS = new Map([[0x376275, [0, 0.25]], [0x0e3f52, [0, 0.5]], [0x82d1ed, [WHITE, 0.4]], [0x63c5e9, [WHITE, 0.25]]]);

const state = ext.state({ chosen: "", own: null }, { persist: true });
const theme = () => (state.chosen === "own" && state.own ? state.own : (PRESETS.find((each) => each.id === state.chosen) ?? PRESETS[0]));

// The numbers the windows are drawn with, or null when everything is as the hotel has it.
let worn = null;
const wear = () => {
  const look = theme();
  if (state.chosen === "") return (worn = null);
  worn = Object.fromEntries(PARTS.map(([part]) => [part, readable(part, parse(look[part]) ?? parse(PRESETS[0][part]))]));
};

function colorOf(element) {
  const rgb = element.color & WHITE;
  if (element.background) {
    const fill = FILLS.get(rgb);
    return fill ? ((element.color & 0xff000000) | mix(worn.title, ...fill)) >>> 0 : null;
  }
  if (CHROME.has(element.type) && rgb === BLUE) return worn.title;
  return BUTTONS.has(element.type) && rgb === WHITE && worn.button !== WHITE ? worn.button : null;
}

// Only what is drawn changes: the windows themselves keep their own colours.
ext.wrap("WindowRendererItem", "render", function (next, element, ...rest) {
  const colour = worn && colorOf(element);
  if (colour === null) return next(element, ...rest);
  const own = element._fillColor;
  element._fillColor = colour;
  try {
    return next(element, ...rest);
  } finally {
    element._fillColor = own;
  }
});
ext.wrap("BitmapSkinRenderer", "draw", function (next, element, bitmap, area, ...rest) {
  const result = next(element, bitmap, area, ...rest);
  if (worn && worn.body !== WHITE && FRAMES.has(element.type)) {
    const [r, g, b] = [(worn.body >> 16) & 255, (worn.body >> 8) & 255, worn.body & 255];
    // The title bar is part of the frame's picture and keeps its own colour.
    const inside = area.clone();
    inside.y += TITLE;
    inside.height -= TITLE;
    if (inside.height > 0) bitmap.colorTransform(inside, new (oc.class("ColorTransform"))(r / 255, g / 255, b / 255));
  }
  return result;
});

function redraw() {
  const walk = (element) => {
    element.invalidate?.();
    // The desktop only counts its windows, the others also have parts they do not count.
    if (element.children) for (const child of element.children) walk(child);
    else for (let at = 0; at < (element.numChildren ?? 0); at++) walk(element.getChildAt(at));
  };
  for (let layer = 0; layer < 4; layer++) {
    const desktop = ext.ui.windowManager?.getDesktop(layer);
    if (desktop) walk(desktop);
  }
}

const apply = () => {
  wear();
  redraw();
};
state.watch(apply);
wear();
ext.setTimeout(redraw, 0);
ext.own(() => {
  worn = null;
  redraw();
});

ext.parts = { ...ext.parts, state, theme };
