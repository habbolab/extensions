const ext = oc.extension();
const { TILE, tilesOf, skyOf, kept, here, lightOf, watchRoom } = ext.parts;

// Everything is in the canvas of the room, next to its picture and not in it: it stays under the windows, takes no
// mouse, and a photo, which the client makes from the sprites of the room, never has any of it.
const WASH = { fog: [0xc8d0da, 0.2], snow: [0xdfe8f5, 0.08] };
const OVERCAST = { rain: 0xc6cede, thunder: 0x99a3bd };
const FLASH = 0.5;

let unwrap = null;
let scene = null;
let flashAt = 0;
let struck = 0;

const multiply = (a, b) => [16, 8, 0].reduce((out, at) => out | (Math.round((((a >> at) & 255) * ((b >> at) & 255)) / 255) << at), 0);
const colourNow = (sky) => multiply(lightOf(sky.light, new Date().getHours() + new Date().getMinutes() / 60), OVERCAST[sky.kind] ?? 0xffffff);
const idle = (sky) => !here() || (!sky.kind && !sky.light);

function drop() {
  if (!scene) return;
  scene.root.parent?.removeChild(scene.root);
  for (const bitmap of scene.bitmaps) bitmap.dispose();
  scene = null;
}

function build(canvas, sky) {
  const Sprite = canvas.display.constructor;
  const sprite = (into) => into.addChild(Object.assign(new Sprite(), { mouseEnabled: false, mouseChildren: false }));
  const root = sprite(canvas.displayObject);
  const light = sprite(root);
  light.blendMode = "multiply";
  const wash = sprite(root);
  const BitmapData = oc.class("BitmapData");
  const Bitmap = oc.class("Bitmap");
  const layers = (sky.kind ? tilesOf(sky.kind, sky.amount) : []).map((tiles) => ({ ...tiles, sprite: sprite(root), bitmap: BitmapData.fromRgbaBytes(TILE, TILE, tiles.pixels) }));
  const flash = sprite(root);
  flash.visible = false;
  scene = { canvas, key: `${sky.kind} ${sky.amount}`, Bitmap, root, light, wash, flash, layers, bitmaps: layers.map(({ bitmap }) => bitmap), size: "", colour: "" };
}

const fill = (sprite, width, height, color, alpha = 1) => {
  const graphics = sprite.graphics.pixiObject;
  graphics.clear();
  if (alpha) graphics.rect(0, 0, width, height).fill({ color, alpha });
};

// Enough copies of the picture to cover the canvas at this zoom, plus one to move into.
function cover(layer, width, height, zoom) {
  const { sprite } = layer;
  while (sprite.numChildren) sprite.removeChildAt(0);
  const step = TILE * zoom;
  for (let y = 0; y <= Math.ceil(height / step); y++)
    for (let x = 0; x <= Math.ceil(width / step); x++) sprite.addChild(Object.assign(new scene.Bitmap(layer.bitmap), { x: x * TILE, y: y * TILE }));
  Object.assign(sprite, { scaleX: zoom, scaleY: zoom });
}

function flashNow(now, sky) {
  if (sky.kind !== "thunder") return (flashAt = 0);
  if (!flashAt) flashAt = now + 2000;
  if (now >= flashAt) {
    struck = now;
    // Never less than five seconds between two, and each is one swell of light.
    flashAt = now + 5000 + Math.random() * 9000;
  }
  const age = now - struck;
  if (!kept.flashes || !struck || age > 450) return 0;
  return FLASH * (age < 70 ? age / 70 : 1 - (age - 70) / 380);
}

function move(now) {
  const { canvas, layers, light, wash, flash } = scene;
  const sky = skyOf();
  const [width, height, zoom] = [canvas._canvasWidth, canvas._canvasHeight, canvas.displayScale];
  const size = `${width} ${height} ${zoom}`;
  if (size !== scene.size) for (const layer of layers) cover(layer, width, height, zoom);
  const colour = colourNow(sky);
  if (size !== scene.size || colour !== scene.colour) {
    fill(light, width, height, colour, colour === 0xffffff ? 0 : 1);
    fill(wash, width, height, ...(WASH[sky.kind] ?? [0, 0]));
    fill(flash, width, height, 0xf2f4ff);
    Object.assign(scene, { size, colour });
  }
  const step = TILE * zoom;
  const at = (offset, moved) => ((((offset + Math.round(moved) * zoom) % step) + step) % step) - step;
  const seconds = now / 1000;
  for (const { sprite, vx, vy, sway = 0, every = 1 } of layers) {
    sprite.x = at(canvas.screenOffsetX, seconds * vx + sway * Math.sin((seconds / every) * 2 * Math.PI));
    sprite.y = at(canvas.screenOffsetY, seconds * vy);
  }
  const alpha = flashNow(now, sky);
  flash.visible = alpha > 0;
  if (alpha > 0) flash.alpha = alpha;
}

const paint = ext.guard((canvas) => {
  if (canvas !== ext.game.engine?.getActiveRoomActiveCanvas()) return;
  const sky = skyOf();
  if (scene && (scene.canvas !== canvas || scene.key !== `${sky.kind} ${sky.amount}` || !scene.root.parent)) drop();
  if (!scene) build(canvas, sky);
  move(performance.now());
}, "drawing the weather");

// Nothing watches the room while there is no weather.
function follow() {
  const wanted = !idle(skyOf());
  if (wanted && !unwrap)
    unwrap = ext.wrap("RoomSpriteCanvas", "render", function (next, ...args) {
      next(...args);
      paint(this);
    });
  if (wanted) return;
  unwrap?.();
  unwrap = null;
  flashAt = struck = 0;
  drop();
}
ext.own(drop);
ext.own(kept.watch(follow));
watchRoom(follow);
follow();

// Read by others that want to go with the weather.
const heard = () => (idle(skyOf()) ? { kind: "", struck: 0 } : { kind: skyOf().kind, struck });

ext.parts = { ...ext.parts, heard, colourNow };
