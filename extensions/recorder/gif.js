const ext = oc.extension();

// Index 0 of every palette lets the frame before show through.
const COLOURS = 255;
const channel = (colour, at) => (colour >> at) & 255;

// Splits the colours that were counted into at most 255 boxes, the widest and busiest first.
function boxesOf(counts) {
  const spread = (box) => {
    let [wide, at, total] = [0, 0, 0];
    for (const shift of [16, 8, 0]) {
      let [low, high] = [255, 0];
      for (const colour of box) {
        low = Math.min(low, channel(colour, shift));
        high = Math.max(high, channel(colour, shift));
      }
      if (high - low > wide) [wide, at] = [high - low, shift];
    }
    for (const colour of box) total += counts.get(colour);
    return { box, at, total, weight: wide * total };
  };
  if (counts.size <= COLOURS) return [...counts.keys()].map((colour) => [colour]);
  const boxes = [spread([...counts.keys()])];
  while (boxes.length < COLOURS) {
    let widest = 0;
    for (let at = 1; at < boxes.length; at++) if (boxes[at].weight > boxes[widest].weight) widest = at;
    const { box, at, total, weight } = boxes[widest];
    if (!weight) break;
    box.sort((a, b) => channel(a, at) - channel(b, at));
    let [cut, seen] = [0, 0];
    while (cut < box.length - 1 && seen < total / 2) seen += counts.get(box[cut++]);
    boxes.splice(widest, 1, spread(box.slice(0, cut)), spread(box.slice(cut)));
  }
  return boxes.map(({ box }) => box);
}

// A palette for these pixels, and the place of each pixel in it. A pixel of -1 stays as it was.
function indexed(pixels) {
  const counts = new Map();
  for (const colour of pixels) if (colour >= 0) counts.set(colour, (counts.get(colour) ?? 0) + 1);
  const palette = new Uint8Array(256 * 3);
  const places = new Map();
  boxesOf(counts).forEach((box, at) => {
    const sum = [0, 0, 0];
    let total = 0;
    for (const colour of box) {
      const count = counts.get(colour);
      [16, 8, 0].forEach((shift, part) => (sum[part] += channel(colour, shift) * count));
      total += count;
      places.set(colour, at + 1);
    }
    palette.set(sum.map((value) => Math.round(value / total)), (at + 1) * 3);
  });
  return { palette, indexes: Uint8Array.from(pixels, (colour) => places.get(colour) ?? 0) };
}

// The LZW of GIF, with codes of 9 to 12 bits, in blocks of at most 255 bytes.
function compress(indexes) {
  const [CLEAR, END] = [256, 257];
  const bytes = [];
  const table = new Map();
  let [size, next, bits, held] = [9, END + 1, 0, 0];
  const write = (code) => {
    held |= code << bits;
    for (bits += size; bits >= 8; bits -= 8, held >>>= 8) bytes.push(held & 255);
  };
  write(CLEAR);
  let prefix = indexes[0];
  for (let at = 1; at < indexes.length; at++) {
    const key = (prefix << 8) | indexes[at];
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    write(prefix);
    prefix = indexes[at];
    if (next < 4096) {
      table.set(key, next);
      if (next++ === 1 << size && size < 12) size++;
    } else {
      write(CLEAR);
      table.clear();
      [size, next] = [9, END + 1];
    }
  }
  write(prefix);
  write(END);
  if (bits) bytes.push(held & 255);
  const blocks = new Uint8Array(bytes.length + Math.ceil(bytes.length / 255) + 2);
  blocks[0] = 8;
  for (let at = 0, to = 1; at < bytes.length; at += 255) {
    const block = bytes.slice(at, at + 255);
    blocks[to] = block.length;
    blocks.set(block, to + 1);
    to += block.length + 1;
  }
  return blocks;
}

const words = (...values) => values.flatMap((value) => [value & 255, value >> 8]);
const ascii = (text) => Array.from(text, (letter) => letter.charCodeAt(0));

// Makes a GIF that plays for ever. add() takes the RGBA of a frame and the time in ms it was seen.
// With `clear`, what is see through stays see through, and every frame is written whole.
function gifOf(width, height, { clear = false } = {}) {
  const parts = [Uint8Array.from([...ascii("GIF89a"), ...words(width, height), 0, 0, 0, 0x21, 0xff, 11, ...ascii("NETSCAPE2.0"), 3, 1, 0, 0, 0])];
  let shown = null;
  // A frame is written once it is known how long it stays.
  let waiting = null;
  let written = 0;
  let started = 0;
  const write = (until) => {
    // In hundredths, without the rounding adding up.
    const delay = Math.max(2, Math.round((until - started) / 10) - written);
    written += delay;
    const { x, y, w, h, palette, data } = waiting;
    // Clear frames make way for the next one, others stay under it.
    parts.push(Uint8Array.from([0x21, 0xf9, 4, clear ? 0x09 : 0x05, ...words(delay), 0, 0, 0x2c, ...words(x, y, w, h), 0x87]), palette, data);
  };
  // The part that is not as it was: { x, y, w, h, pixels }, or null.
  function changed(rgba) {
    const now = new Int32Array(width * height);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0, at = 0; y < height; y++)
      for (let x = 0; x < width; x++, at++) {
        now[at] = clear && rgba[at * 4 + 3] < 128 ? -1 : (rgba[at * 4] << 16) | (rgba[at * 4 + 1] << 8) | rgba[at * 4 + 2];
        if (shown && shown[at] === now[at]) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = y;
      }
    if (right < 0) return null;
    if (clear) [left, top, right, bottom] = [0, 0, width - 1, height - 1];
    const [w, h] = [right - left + 1, bottom - top + 1];
    const pixels = new Int32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const at = (top + y) * width + left + x;
        pixels[y * w + x] = !clear && shown && shown[at] === now[at] ? -1 : now[at];
      }
    shown = now;
    return { x: left, y: top, w, h, pixels };
  }
  return {
    add(rgba, time) {
      const part = changed(rgba);
      if (!part) return;
      if (waiting) write(time);
      else started = time;
      const { pixels, ...place } = part;
      const { palette, indexes } = indexed(pixels);
      waiting = { ...place, palette, data: compress(indexes) };
    },
    // The parts of the file, ready for a Blob.
    end(time) {
      if (!waiting) return [];
      write(time);
      waiting = null;
      return [...parts, Uint8Array.of(0x3b)];
    },
  };
}

ext.parts = { ...ext.parts, gifOf };
