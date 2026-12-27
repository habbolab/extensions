const ext = oc.extension();
const { xml, INK, between, readHex, toNumber, hslOf, hexOf } = ext.parts;
const { node, container, background, action, field, line, picture } = xml;

const BUTTON = 24;
const STEP = 24;

// Boxes in rows that can be pressed: `${name}_0` with `${name}_0_on` around the chosen one.
const boxes = (x, y, columns, rows, size, name, inside) =>
  Array.from({ length: columns * rows }, (_, at) =>
    node("region", { x: x + (at % columns) * (size + 3), y: y + Math.floor(at / columns) * (size + 3), width: size, height: size, params: 17, style: 0, name: `${name}_${at}`, treshold: 0 },
      background(0, 0, size, size, "ff222222", `${name}_${at}_on`, "", { visible: "false" }) + inside(size, `${name}_${at}`))).join("");
const swatches = (x, y, columns, rows, size, name) =>
  boxes(x, y, columns, rows, size, name, (side, box) => background(1, 1, side - 2, side - 2, "ffa1a19b", "", background(1, 1, side - 4, side - 4, "ffffffff", `${box}_fill`)));
const pictures = (x, y, columns, rows, size, name) =>
  boxes(x, y, columns, rows, size, name, (side, box) => background(2, 2, side - 4, side - 4, "ffe9e9e1", "", picture(0, 0, side - 4, side - 4, `${box}_picture`)));

// A caption, less, a number that can be typed, and more.
const stepper = (x, y, w, name) => {
  const right = w - 2 * BUTTON - 46;
  return container(x, y, w, STEP, `${name}_row`,
    line(0, 3, right - 4, `${name}_caption`, { ink: INK.text }) + action(right, 0, BUTTON, `${name}_less`, "-", "", 22) + field(right + BUTTON + 1, 0, 44, name) + action(right + BUTTON + 46, 0, BUTTON, `${name}_more`, "+", "", 22));
};
function setUpStepper(view, name, caption, { step, low, high, turns = false }, ref) {
  const set = (value) => Number.isFinite(value) && ref.set(turns ? (value + 360) % 360 : between(Math.round(value), low, high));
  view.write(`${name}_caption`, caption);
  view.onClick(`${name}_less`, () => set(ref.get() - step));
  view.onClick(`${name}_more`, () => set(ref.get() + step));
  view.onChange(name, () => {
    const typed = view.valueOf(name).trim();
    if (/^-?\d+$/.test(typed) && Number(typed) !== ref.get()) set(Number(typed));
  });
}
// What somebody types is left alone while it says the same.
const drawStepper = (view, name, value) => view.valueOf(name).trim() !== String(value) && view.fill(name, String(value));

const paint = (view, name, colour) => {
  const element = view.find(name);
  const wanted = (0xff000000 | colour) >>> 0;
  if (element && element.color !== wanted) element.color = wanted;
};
const BASES = [0, 28, 48, 90, 140, 175, 205, 230, 265, 295, 330];
const LEVELS = [[70, 45], [75, 72], [60, 25], [35, 55], [90, 55], [80, 88]];
const GREYS = [4, 96, 35, 65, 50, 80];
// Greys in the first column, then a colour in each.
const swatchColours = (rows) => LEVELS.slice(0, rows).flatMap(([s, l], row) => [hexOf({ h: 0, s: 0, l: GREYS[row] }), ...BASES.map((h) => hexOf({ h, s, l }))]);

const HSL = [["h", "Hue", { step: 10, turns: true }], ["s", "Saturation", { step: 5, low: 0, high: 100 }], ["l", "Lightness", { step: 5, low: 0, high: 100 }]];
const COLUMNS = 12;
// A colour of your own: how it is chosen, swatches, its number, and steps. `last` is one more stepper.
const picker = (x, y, w, h, name) => {
  const size = Math.min(20, Math.floor((w + 3) / COLUMNS) - 3);
  const rows = h > 300 ? LEVELS.length : 2;
  const below = y + 32 + rows * (size + 3) + 5;
  return xml.menu(x, y, w - 76, `${name}_mode`) + field(x + w - 70, y, 70, `${name}_hex`) + swatches(x, y + 32, COLUMNS, rows, size, `${name}_swatch`) +
    [...HSL.map(([key]) => key), "last"].map((key, at) => stepper(x, below + at * STEP, w, `${name}_${key}`)).join("");
};
function setUpPicker(view, name, choices, mode, colour, [caption, limits, last]) {
  const rows = view.find(`${name}_swatch_${2 * COLUMNS}`) ? LEVELS.length : 2;
  const colours = swatchColours(rows);
  view.menu(`${name}_mode`, choices, mode);
  const choose = (hex) => colour.set(hex);
  colours.forEach((hex, at) => {
    paint(view, `${name}_swatch_${at}_fill`, toNumber(hex));
    view.onClick(`${name}_swatch_${at}`, () => choose(hex));
  });
  view.onChange(`${name}_hex`, () => {
    const typed = readHex(view.valueOf(`${name}_hex`));
    if (typed && typed !== colour.get()) choose(typed);
  });
  for (const [key, words, steps] of HSL)
    setUpStepper(view, `${name}_${key}`, words, steps, { get: () => hslOf(colour.get())[key], set: (value) => choose(hexOf({ ...hslOf(colour.get()), [key]: value })) });
  setUpStepper(view, `${name}_last`, caption, limits, last);
  return () => {
    const hex = colour.get();
    if (readHex(view.valueOf(`${name}_hex`)) !== hex) view.fill(`${name}_hex`, hex);
    colours.forEach((each, at) => view.show(`${name}_swatch_${at}_on`, each === hex));
    for (const [key] of HSL) drawStepper(view, `${name}_${key}`, hslOf(hex)[key]);
    drawStepper(view, `${name}_last`, last.get());
  };
}

ext.parts = { ...ext.parts, pictures, stepper, setUpStepper, drawStepper, picker, setUpPicker };
