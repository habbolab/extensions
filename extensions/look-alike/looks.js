const ext = oc.extension();

// What a furni icon looks like, in 55 bytes: up to five colours with their share, the size of what is
// drawn, and how much of every part of an 8 by 8 grid it covers.
const COLOURS = 5;
const SHAPE = 1 + COLOURS * 4;
const LENGTH = SHAPE + 2 + 32;

const LINEAR = Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
// OKLab: distances in it are about what the eye sees.
function labOf(r, g, b) {
  const [lr, lg, lb] = [LINEAR[r], LINEAR[g], LINEAR[b]];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const apart = (a, b, light = 1) => Math.hypot((a[0] - b[0]) * light, a[1] - b[1], a[2] - b[2]);

// The colours that are drawn most, near ones counted together. Black outlines only count for furni that is mostly black.
function dominant(rgba) {
  const buckets = new Map();
  let [drawn, dark] = [0, 0];
  for (let at = 0; at < rgba.length; at += 4) {
    if (rgba[at + 3] < 128) continue;
    const [r, g, b] = [rgba[at], rgba[at + 1], rgba[at + 2]];
    drawn++;
    const black = Math.max(r, g, b) < 24;
    if (black) dark++;
    const key = black ? -1 : ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? buckets.set(key, [0, 0, 0, 0]).get(key);
    bucket[0] += r;
    bucket[1] += g;
    bucket[2] += b;
    bucket[3]++;
  }
  if (dark < drawn * 0.55) {
    buckets.delete(-1);
    drawn -= dark;
  }
  const groups = [];
  for (const [r, g, b, count] of [...buckets.values()].sort((a, b) => b[3] - a[3])) {
    const lab = labOf(r / count, g / count, b / count);
    const near = groups.find((group) => apart(group.lab, lab) < 0.09);
    if (near) {
      near.sum = [near.sum[0] + r, near.sum[1] + g, near.sum[2] + b];
      near.count += count;
    } else groups.push({ lab, sum: [r, g, b], count });
  }
  return groups.sort((a, b) => b.count - a.count).slice(0, COLOURS).map(({ sum, count }) => [...sum.map((value) => Math.round(value / count)), Math.max(1, Math.round((count / drawn) * 255))]);
}

// null when nothing is drawn.
function lookOf(rgba, width, height) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  if (right < 0) return null;
  const look = new Uint8Array(LENGTH);
  const colours = dominant(rgba);
  look[0] = colours.length;
  colours.forEach((colour, at) => look.set(colour, 1 + at * 4));
  const [w, h] = [right - left + 1, bottom - top + 1];
  look[SHAPE] = Math.min(255, w);
  look[SHAPE + 1] = Math.min(255, h);
  // The drawing in the middle of a square, so that wide and tall stay what they are.
  const side = Math.max(w, h);
  const cover = new Float32Array(64);
  const [ox, oy] = [(side - w) / 2, (side - h) / 2];
  const part = side / 8;
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      if (rgba[(y * width + x) * 4 + 3] < 128) continue;
      const [x0, y0] = [x - left + ox, y - top + oy];
      for (let row = Math.floor(y0 / part); row < 8 && row * part < y0 + 1; row++)
        for (let column = Math.floor(x0 / part); column < 8 && column * part < x0 + 1; column++)
          cover[row * 8 + column] += Math.max(0, Math.min(x0 + 1, (column + 1) * part) - Math.max(x0, column * part)) * Math.max(0, Math.min(y0 + 1, (row + 1) * part) - Math.max(y0, row * part));
    }
  for (let at = 0; at < 64; at++) look[SHAPE + 2 + (at >> 1)] |= Math.min(15, Math.round((cover[at] / (part * part)) * 15)) << (at & 1 ? 4 : 0);
  return look;
}

// Worked out once for every look, as all of them are gone through at once.
const colours = new WeakMap();
const coloursIn = (look) => {
  let found = colours.get(look);
  if (!found) {
    found = Array.from({ length: look[0] }, (_, at) => {
      const rgb = [look[1 + at * 4], look[2 + at * 4], look[3 + at * 4]];
      return { rgb, lab: labOf(...rgb), share: look[4 + at * 4] / 255 };
    });
    colours.set(look, found);
  }
  return found;
};
const hexOf = ([r, g, b]) => `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
const rgbOf = (hex) => {
  const found = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  return found ? [0, 2, 4].map((at) => parseInt(found[1].slice(at, at + 2), 16)) : null;
};

// How much of a furni looks like this colour, 0 to 1. Shades of a colour are that colour, so for one
// that is not grey lightness counts for less than tint.
function colourScore(look, lab) {
  const grey = Math.hypot(lab[1], lab[2]) < 0.04;
  let score = 0;
  for (const colour of coloursIn(look)) {
    const far = apart(colour.lab, lab, grey ? 0.8 : 0.55);
    score += colour.share * Math.max(0, 1 - (far / (grey ? 0.16 : 0.17)) ** 2);
  }
  return score;
}

const cover = (look, at) => (look[SHAPE + 2 + (at >> 1)] >> (at & 1 ? 4 : 0)) & 15;
// 0 is the same shape.
function shapeGap(a, b) {
  let sum = 0;
  for (let at = 0; at < 64; at++) sum += Math.abs(cover(a, at) - cover(b, at));
  const [aw, ah, bw, bh] = [a[SHAPE], a[SHAPE + 1], b[SHAPE], b[SHAPE + 1]];
  return (sum / 960) * 2 + Math.abs(Math.log(aw / ah / (bw / bh))) * 0.3 + Math.abs(Math.log((aw * ah) / (bw * bh))) * 0.15;
}
// Every colour of one against the nearest of the other, both ways.
function colourGap(mine, theirs) {
  const one = (from, to) => {
    let [sum, shares] = [0, 0];
    for (const colour of from) {
      sum += colour.share * Math.min(...to.map((other) => apart(colour.lab, other.lab) + Math.abs(colour.share - other.share) * 0.08));
      shares += colour.share;
    }
    return sum / shares;
  };
  return mine.length && theirs.length ? (one(mine, theirs) + one(theirs, mine)) * 2 : 1;
}

// The nearest first: [[key, gap]]. match: "both", "colour" or "shape".
function nearest(subject, keys, looks, match = "both", most = 200) {
  const mine = coloursIn(subject);
  const found = [];
  for (const key of keys) {
    const look = looks.get(key);
    if (!look) continue;
    // Shape is cheap: what is far off in it is not looked at further.
    const shape = match === "colour" ? 0 : shapeGap(subject, look);
    if (shape > 1.1) continue;
    const colour = match === "shape" ? 0 : colourGap(mine, coloursIn(look));
    found.push([key, shape + colour]);
  }
  return found.sort((a, b) => a[1] - b[1]).slice(0, most);
}

ext.parts = { ...ext.parts, labOf, lookOf, coloursIn, hexOf, rgbOf, colourScore, shapeGap, nearest };
