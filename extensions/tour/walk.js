const ext = oc.extension();
const { ZOOMS, onVisit } = ext.parts;

const GLIDE = 900;
const FRAME = 16;

const tour = ext.state({ spots: [], at: 0 });
let home = null;
let moving = null;

const engine = () => ext.game.engine;
const canvasNow = () => engine()?.getActiveRoomActiveCanvas();

// The tile in the middle of the screen, and the zoom closest to the one you have.
function seen() {
  const canvas = canvasNow();
  const Vector = oc.class("Vector3d");
  const point = {
    x: (canvas._canvasWidth / 2 - canvas.screenOffsetX) / canvas.scale - canvas._canvasWidth / 2,
    y: (canvas._canvasHeight / 2 - canvas.screenOffsetY) / canvas.scale - canvas._canvasHeight / 2,
  };
  const tile = canvas.geometry.getPlanePosition(point, new Vector(0, 0, 0), new Vector(1, 0, 0), new Vector(0, 1, 0));
  const percent = (canvas.scale * canvas.geometry.scale * 100) / 64;
  return { x: tile.x, y: tile.y, zoom: ZOOMS.reduce((best, zoom) => (Math.abs(zoom - percent) < Math.abs(best - percent) ? zoom : best)) };
}

const zoom = (canvas, scale) => engine().setRoomCanvasScale(ext.game.room.id, canvas.getId(), scale, null, null, false, true);
function put(canvas, x, y) {
  canvas.screenOffsetX = Math.round(x);
  canvas.screenOffsetY = Math.round(y);
  engine().syncRoomCameraLocationToCanvasOffset(ext.game.room.id, canvas);
}
const halt = () => {
  moving?.();
  moving = null;
};

// Brings a spot to the middle of the screen.
function look(spot) {
  const canvas = canvasNow();
  if (!canvas) return;
  halt();
  zoom(canvas, (spot.zoom * 64) / (100 * canvas.geometry.scale));
  const point = canvas.geometry.getScreenPoint(new (oc.class("Vector3d"))(spot.x, spot.y, 0));
  const to = [canvas._canvasWidth / 2 - (point.x + canvas._canvasWidth / 2) * canvas.scale, canvas._canvasHeight / 2 - (point.y + canvas._canvasHeight / 2) * canvas.scale];
  const from = [canvas.screenOffsetX, canvas.screenOffsetY];
  const started = performance.now();
  const stop = ext.setInterval(() => {
    if (canvas !== canvasNow()) return halt();
    const share = Math.min(1, (performance.now() - started) / GLIDE);
    const ease = share * share * (3 - 2 * share);
    put(canvas, ...to.map((end, at) => from[at] + (end - from[at]) * ease));
    if (share === 1) halt();
  }, FRAME);
  moving = stop;
}

function show(at) {
  if (at < 0 || at >= tour.spots.length) return;
  tour.at = at;
  look(tour.spots[at]);
}

function begin(spots) {
  const canvas = canvasNow();
  if (!canvas || !spots.length) return false;
  end();
  home = { room: ext.game.room.id, canvas, x: canvas.screenOffsetX, y: canvas.screenOffsetY, scale: canvas.scale };
  tour.spots = spots.map((spot) => ({ ...spot }));
  show(0);
  return true;
}

// Ends the walk and gives the view back as it was.
function end() {
  halt();
  const back = home;
  home = null;
  if (tour.spots.length) Object.assign(tour, { spots: [], at: 0 });
  // The view goes with its room.
  if (!back || back.room !== ext.game.room?.id || back.canvas !== canvasNow()) return;
  zoom(back.canvas, back.scale);
  put(back.canvas, back.x, back.y);
}
onVisit((named) => !named && end());
ext.own(end);

ext.parts = { ...ext.parts, tour, seen, look, begin, show, end };
