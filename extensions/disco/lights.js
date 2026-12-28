const ext = oc.extension();
const { overlay, layer, floorOf, pulse, mix, heard, onVisit } = ext.parts;

const PALETTES = [
  ["party", "Party", [0xff4f8b, 0x41d9ff, 0xffd23f, 0x9b5cff, 0x4cff8f]],
  ["warm", "Warm", [0xff5a36, 0xffa62b, 0xff3f81, 0xffd23f]],
  ["cool", "Cool", [0x2f6bff, 0x20e3d2, 0x8a5cff, 0x3fd07a]],
  ["mono", "Red", [0xff3b3b, 0x8f1530, 0xff7a5c]],
];
const STRENGTHS = [["soft", "Soft"], ["strong", "Strong"]];
const EFFECTS = [["wash", "Colour wash"], ["spots", "Spotlights"], ["tiles", "Dance floor"], ["ball", "Mirror ball"]];
const BALL = "party_ball";
const TICK = 50;
const SPOTS = 3;
const LOOK_AGAIN = 2000;

const kept = ext.state({ source: "auto", palette: "party", strength: "soft", wash: true, spots: true, tiles: true, ball: true }, { persist: true });
const now = ext.state({ on: false, from: "" });
const local = layer(1024);

const count = pulse();
let step = { count: 0, fade: 1 };
let floor = null;
let looked = 0;
let wash = null;
let ball = null;

const colours = () => (PALETTES.find(([id]) => id === kept.palette) ?? PALETTES[0])[2];
// The colour of place `n` right now, on its way from the one before.
const colour = (n) => {
  const list = colours();
  const at = (turn) => list[(((turn + n) % list.length) + list.length) % list.length];
  return mix(at(step.count - 1), at(step.count), step.fade);
};
const bold = () => (kept.strength === "strong" ? 1.6 : 1);

function circle(point, x, y, z, radius) {
  return Array.from({ length: 24 }, (_, n) => point(x + Math.cos((n / 12) * Math.PI) * radius, y + Math.sin((n / 12) * Math.PI) * radius, z)).flat();
}

const drawing = overlay({
  tiles({ tile, fill }) {
    if (!kept.tiles || !floor) return;
    const shapes = [[], [], []];
    // This is drawn over the room, so the tiles somebody is seen on stay dark.
    const stood = new Set((ext.game.room?.users ?? []).flatMap(({ x, y }) => [`${x},${y}`, `${x - 1},${y - 1}`]));
    for (const [at, z] of floor.tiles) {
      if (stood.has(at)) continue;
      const [x, y] = at.split(",").map(Number);
      // Every other tile, in three groups that each have their own colour.
      if ((x + y) % 2 === 0) shapes[(((x - y) / 2) % 3 + 3) % 3].push(tile(x, y, z));
    }
    shapes.forEach((list, n) => fill(list, { color: colour(n), alpha: 0.2 * bold() }));
  },
  spots({ point, fill }) {
    if (!kept.spots || !floor?.tiles.size) return;
    const all = [...floor.tiles.keys()].map((at) => at.split(",").map(Number));
    const [low, high] = [Math.min, Math.max].map((pick) => [0, 1].map((at) => pick(...all.map((tile) => tile[at]))));
    const time = performance.now() / 1000;
    for (let n = 0; n < SPOTS; n++) {
      const [x, y] = [0, 1].map((at) => low[at] + (high[at] - low[at]) * (0.5 + 0.42 * Math.sin(time * (0.5 + 0.17 * n + 0.11 * at) + n * 2.1 + at * 1.7)));
      const z = floor.z(Math.round(x), Math.round(y));
      for (const [radius, alpha] of [[1.6, 0.14], [1.1, 0.16], [0.6, 0.2]]) fill([circle(point, x, y, z, radius)], { color: colour(n * 2 + 1), alpha: alpha * bold() });
    }
  },
});

// A wash over the whole room, next to its picture and not in it, so a photo for the hotel has none of it.
function paintWash(canvas) {
  if (wash && (wash.canvas !== canvas || !wash.sprite.parent)) dropWash();
  if (!wash) {
    const sprite = Object.assign(new canvas.display.constructor(), { mouseEnabled: false, mouseChildren: false, blendMode: "multiply" });
    canvas.displayObject.addChild(sprite);
    wash = { canvas, sprite };
  }
  const graphics = wash.sprite.graphics.pixiObject;
  graphics.clear();
  if (kept.wash) graphics.rect(0, 0, canvas._canvasWidth, canvas._canvasHeight).fill({ color: mix(0xffffff, colour(0), kept.strength === "strong" ? 0.6 : 0.35), alpha: 1 });
}
function dropWash() {
  wash?.sprite.parent?.removeChild(wash.sprite);
  wash = null;
}

// A mirror ball of your own above the middle of the floor.
function hang() {
  if (ball && (!kept.ball || !ball.alive())) {
    ball.remove();
    ball = null;
  }
  if (ball || !kept.ball || !floor?.tiles.size) return;
  const all = [...floor.tiles.keys()].map((at) => at.split(",").map(Number));
  const mid = [0, 1].map((at) => all.reduce((sum, tile) => sum + tile[at], 0) / all.length);
  const [x, y] = all.reduce((best, tile) => (Math.hypot(tile[0] - mid[0], tile[1] - mid[1]) < Math.hypot(best[0] - mid[0], best[1] - mid[1]) ? tile : best));
  ball = local.furni(ext.game.room.id, BALL, { x, y, z: floor.z(x, y) });
}

function tick() {
  const canvas = ext.game.room && ext.game.engine?.getActiveRoomActiveCanvas();
  if (!canvas || document.hidden) return;
  const time = performance.now();
  if (!floor || time - looked > LOOK_AGAIN) {
    floor = floorOf();
    looked = time;
  }
  const music = heard(kept.source, time);
  step = count(music?.beat ?? null, time);
  now.from = music?.from ?? "No music";
  hang();
  paintWash(canvas);
  drawing.redraw();
}

let timer = null;
function start() {
  if (timer) return;
  timer = ext.setInterval(tick, TICK);
  now.on = true;
  drawing.show(true);
}
function stop() {
  if (!timer) return;
  timer();
  timer = null;
  floor = ball = null;
  drawing.show(false);
  dropWash();
  local.clear();
  Object.assign(now, { on: false, from: "" });
}
onVisit((named) => {
  if (named) return;
  floor = ball = null;
  local.clear();
  dropWash();
});
ext.own(dropWash);

ext.parts = { ...ext.parts, PALETTES, STRENGTHS, EFFECTS, BALL, kept, now, start, stop };
