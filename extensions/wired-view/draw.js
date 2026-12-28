const ext = oc.extension();
const { kindOf, read, spotOf } = ext.parts;

const COLORS = { trigger: 0x3f9b4c, condition: 0xc27c0e, effect: 0x418db0, selector: 0xffffff, addon: 0xffffff, variable: 0xffffff };
const DARK = { color: 0x000000, alpha: 0.55 };
const LIGHT = 0xffe45c;

// From about the middle of a box to the floor of a furni.
const middle = (pen, { x, y, z, w, h }, up = 0) => pen.point(x + (w - 1) / 2, y + (h - 1) / 2, z + up);
const square = ([x, y], size) => [x - size, y - size, size * 2, size * 2];
const footprint = (pen, { x, y, z, w, h }) => pen.tile(x, y, z, w, h);

// A line from every box to each furni it uses. With `outlines`, the furni are marked too.
function drawLines(pen, items, boxes, { outlines = false } = {}) {
  const lines = new Map();
  for (const box of boxes) {
    const from = middle(pen, spotOf(box), 0.3);
    const color = COLORS[kindOf(box.className)];
    if (!lines.has(color)) lines.set(color, { paths: [], ends: [], shapes: [] });
    const { paths, ends, shapes } = lines.get(color);
    for (const id of read.get(box.id) ?? []) {
      if (!items.has(id)) continue;
      const spot = spotOf(items.get(id));
      const to = middle(pen, spot);
      paths.push([...from, ...to]);
      ends.push(from, to);
      if (outlines) shapes.push(footprint(pen, spot));
    }
  }
  const all = [...lines.values()];
  pen.stroke(all.flatMap(({ paths }) => paths), { width: 4, ...DARK }, false);
  pen.rects(all.flatMap(({ ends }) => ends).map((end) => square(end, 3)), DARK);
  for (const [color, { paths, ends, shapes }] of lines) {
    pen.stroke(shapes, { width: 2, color });
    pen.stroke(paths, { width: 2, color }, false);
    pen.rects(ends.map((end) => square(end, 2)), { color });
  }
}

// The boxes that just fired, and what they use.
function drawLight(pen, items, boxes) {
  const ids = new Set(boxes.flatMap((box) => [box.id, ...(read.get(box.id) ?? [])]));
  const shapes = [...ids].filter((id) => items.has(id)).map((id) => footprint(pen, spotOf(items.get(id))));
  pen.fill(shapes, { color: LIGHT, alpha: 0.35 });
  pen.stroke(shapes, { width: 2, color: LIGHT });
}

Object.assign(ext.parts, { drawLines, drawLight });
