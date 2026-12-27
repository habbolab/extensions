const { spotOf, move } = oc.extension().parts;

const SHAPES = [["row", "Row"], ["column", "Column"], ["grid", "Grid"], ["left", "Same left side"], ["top", "Same top"], ["across", "Spread across"], ["down", "Spread down"]];

const spread = (list, near, size) => {
  const sorted = [...list].sort((a, b) => a[near] - b[near]);
  const [first, last] = [sorted[0], sorted.at(-1)];
  const room = last[near] + last[size] - first[near] - sorted.reduce((sum, each) => sum + each[size], 0);
  const gap = sorted.length > 1 ? room / (sorted.length - 1) : 0;
  let at = first[near];
  return new Map(sorted.map((each) => {
    const start = Math.round(at);
    at += each[size] + gap;
    return [each, start];
  }));
};

// New places for items with a place and a box, all in steps. The first one stays where it is.
function arrange(items, { shape, across = 0, down = 0, columns = 1, slant = false }) {
  if (items.length < 2) return items.map(({ place }) => place);
  const list = items.map(({ place, box }) => {
    const [x, y] = spotOf(place);
    return { place, left: x + box.left, top: y + box.top, width: box.width, height: box.height };
  });
  const [first] = list;
  const fall = first.place.side === "r" ? 0.5 : -0.5;
  // Along a wall, everything goes down with it.
  const sink = (left) => (slant ? Math.round((left - first.left) * fall) : 0);
  const to = (each, left, top) => move(each.place, left - each.left, top - each.top);
  if (shape === "left") return list.map((each) => to(each, first.left, each.top));
  if (shape === "top") return list.map((each) => to(each, each.left, first.top + sink(each.left)));
  if (shape === "across" || shape === "down") {
    const [near, size] = shape === "across" ? ["left", "width"] : ["top", "height"];
    const starts = spread(list, near, size);
    return list.map((each) => (near === "left" ? to(each, starts.get(each), each.top) : to(each, each.left, starts.get(each))));
  }
  const wide = shape === "row" ? list.length : shape === "column" ? 1 : Math.max(1, columns);
  const widths = Array.from({ length: wide }, (_, at) => Math.max(0, ...list.filter((_, index) => index % wide === at).map(({ width }) => width)));
  const heights = Array.from({ length: Math.ceil(list.length / wide) }, (_, at) => Math.max(...list.slice(at * wide, (at + 1) * wide).map(({ height }) => height)));
  const before = (sizes, at, gap) => sizes.slice(0, at).reduce((sum, size) => sum + size + gap, 0);
  return list.map((each, at) => {
    const left = first.left + before(widths, at % wide, across);
    return to(each, left, first.top + before(heights, Math.floor(at / wide), down) + sink(left));
  });
}

Object.assign(oc.extension().parts, { SHAPES, arrange });
