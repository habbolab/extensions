const ext = oc.extension();

// Square pictures of TILE pixels that repeat without a seam, drawn pixel by pixel.
const TILE = 384;
const COUNT = { light: 0.5, normal: 1, heavy: 2 };

// The same every time, so a picture does not change when it is made again.
const random = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

function canvas() {
  const pixels = new Uint8ClampedArray(TILE * TILE * 4);
  const set = (x, y, colour, alpha) => {
    const at = ((((y % TILE) + TILE) % TILE) * TILE + (((x % TILE) + TILE) % TILE)) * 4;
    pixels.set([colour >> 16, (colour >> 8) & 255, colour & 255, alpha], at);
  };
  return { pixels, set };
}

const LEAF = ["...##....", "..###o#..", ".###o###.", "###o####.", "##o#####.", ".o#####..", ".o.###...", "o........"];
const LEAVES = [[0xd9822b, 0x8a4a12], [0xc0473b, 0x74231c], [0xd8b02c, 0x86660e]];
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const DRAWS = {
  rain({ set }, next, count, far) {
    const length = far ? 7 : 11;
    for (let n = 0; n < (far ? 200 : 135) * count; n++) {
      const [x, y] = [Math.floor(next() * TILE), Math.floor(next() * TILE)];
      for (let step = 0; step < length; step++) set(x - Math.floor(step / 4), y + step, far ? 0x9fb8d8 : 0xd4e6ff, far ? 130 : 110 + step * 12);
    }
  },
  snow({ set }, next, count, far) {
    for (let n = 0; n < (far ? 180 : 90) * count; n++) {
      const [x, y] = [Math.floor(next() * TILE), Math.floor(next() * TILE)];
      const plus = !far && next() < 0.5;
      const dots = plus ? [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] : [[0, 0], [1, 0], [0, 1], [1, 1]];
      for (const [a, b] of dots) set(x + a, y + b, 0xffffff, far ? 170 : 255);
      if (!far) for (const [a, b] of dots) if (!dots.some(([c, d]) => c === a && d === b + 1)) set(x + a, y + b + 1, 0x8fa3c4, 200);
    }
  },
  leaves({ set }, next, count, far) {
    for (let n = 0; n < (far ? 14 : 10) * count; n++) {
      const [x, y] = [Math.floor(next() * TILE), Math.floor(next() * TILE)];
      const [light, dark] = LEAVES[Math.floor(next() * LEAVES.length)];
      const flip = next() < 0.5;
      LEAF.forEach((row, b) => [...row].forEach((dot, a) => dot !== "." && set(x + (flip ? 8 - a : a), y + b, dot === "o" ? dark : light, far ? 190 : 255)));
    }
  },
  // Soft patches in blocks of four pixels, thinned with a dither so their edges stay pixels.
  fog({ set }, next, count, far) {
    const patches = Array.from({ length: Math.round((far ? 22 : 16) * count) }, () => [next() * TILE, next() * TILE, 60 + next() * 90]);
    const wrap = (d) => Math.min(Math.abs(d), TILE - Math.abs(d));
    for (let y = 0; y < TILE; y += 4)
      for (let x = 0; x < TILE; x += 4) {
        const thick = Math.min(1, patches.reduce((sum, [px, py, r]) => sum + Math.max(0, 1 - Math.hypot(wrap(x - px), wrap(y - py) * 2.5) / r) * 0.6, 0));
        const level = Math.floor(thick * 5 + DITHER[((y >> 2) % 4) * 4 + ((x >> 2) % 4)] / 16);
        if (level > 0) for (let n = 0; n < 16; n++) set(x + (n % 4), y + (n >> 2), 0xe4e8ee, level * 12);
      }
  },
};

function tile(kind, amount, far) {
  const drawing = canvas();
  DRAWS[kind](drawing, random(far ? 7919 : 104729), COUNT[amount], far);
  return drawing.pixels;
}

// How the pictures of a kind move, the far one first: speeds in pixels a second, sway in pixels and seconds.
const MOTION = {
  rain: [{ vx: -70, vy: 280 }, { vx: -110, vy: 450 }],
  thunder: [{ vx: -110, vy: 330 }, { vx: -170, vy: 520 }],
  snow: [{ vx: 4, vy: 22, sway: 8, every: 5 }, { vx: -6, vy: 40, sway: 14, every: 4 }],
  leaves: [{ vx: 26, vy: 30, sway: 18, every: 4.5 }, { vx: 42, vy: 46, sway: 26, every: 3.2 }],
  fog: [{ vx: 7, vy: 0 }, { vx: -12, vy: 1 }],
};
const made = new Map();
// Kept, as fog takes a moment to make.
function tilesOf(kind, amount) {
  const key = `${kind} ${amount}`;
  if (!made.has(key)) made.set(key, MOTION[kind].map((motion, at) => ({ ...motion, pixels: tile(kind === "thunder" ? "rain" : kind, amount, at === 0) })));
  return made.get(key);
}

ext.parts = { ...ext.parts, TILE, tilesOf };
