const ext = oc.extension();
const { mirror, copyObject } = ext.parts;

// An id the client keeps for rooms of its own, which no hotel room has.
const HOUSE = 2147418112 + 64000;
const WALLS = 4;

const vector = (x, y, z) => new (oc.class("Vector3d"))(x, y, z);

// The floor of a room: [{ x, y, z }]
function tilesOf(parser) {
  const tiles = [];
  parser._tileMatrix.forEach((row, y) => row.forEach((z, x) => z >= 0 && tiles.push({ x, y, z })));
  return tiles;
}

// Turns a camera a quarter at a time around the middle of the floor.
function aim(geometry, turn, middle) {
  const angle = -135 + 90 * turn;
  geometry.direction = vector(angle, 30, 0);
  geometry.setDepthVector(vector(angle, 0.5, 0));
  geometry.adjustLocation(vector(middle.x, middle.y, middle.z), 30);
}

// How far from the middle of the view the room reaches, walls included.
function reach(geometry, tiles) {
  let [x, y] = [1, 1];
  for (const tile of tiles)
    for (const [dx, dy] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]])
      for (const up of [0, WALLS]) {
        const point = geometry.getScreenPoint(vector(tile.x + dx, tile.y + dy, tile.z + up));
        if (!point) continue;
        x = Math.max(x, Math.abs(point.x));
        y = Math.max(y, Math.abs(point.y));
      }
  return { x, y };
}

// The tile under a point of the view, the highest first as that one is in front.
function tileAt(geometry, tiles, point) {
  for (const z of [...new Set(tiles.map((tile) => tile.z))].sort((a, b) => b - a)) {
    const at = geometry.getPlanePosition(point, vector(0, 0, z), vector(1, 0, 0), vector(0, 1, 0));
    const found = tiles.find((tile) => tile.z === z && tile.x === Math.round(at.x) && tile.y === Math.round(at.y));
    if (found) return found;
  }
  return null;
}

// A miniature of the room you are in, drawn by the client itself in a room only you have.
function build() {
  const { engine, room } = ext.game;
  const real = engine.getObjectRoom(room.id);
  const parser = real?.getEventHandler()?._planeParser;
  if (!parser) return null;
  engine.initializeRoom(HOUSE, parser.getXML());
  const copy = engine.getObjectRoom(HOUSE);
  if (!copy) return null;
  copy.setEventHandler(null);
  const tiles = tilesOf(parser);
  const middle = ["x", "y", "z"].reduce((found, key) => ({ ...found, [key]: (Math.min(...tiles.map((t) => t[key])) + Math.max(...tiles.map((t) => t[key]))) / 2 }), {});
  const canvasId = engine._activeRoomActiveCanvas;
  const made = new Map();
  engine.createRoomCanvas(HOUSE, canvasId, 64, 64, 64);
  const canvas = engine.getRoomCanvas(HOUSE, canvasId);
  const picture = canvas.displayObject;
  canvas.mouseListener = null;
  picture.mouseEnabled = false;
  picture.mouseChildren = false;
  canvas.useMask = true;
  // The client leaves out what is off the canvas at full size, and the miniature is mostly smaller.
  canvas.skipSpriteVisibilityChecking();
  let shape = "";
  let half = { x: 1, y: 1 };

  // How the room is turned, and whether the client's small or large pictures are used.
  function frame(turn, size) {
    const next = `${turn} ${size}`;
    if (next === shape) return;
    shape = next;
    canvas.geometry.scale = size;
    aim(canvas.geometry, turn, middle);
    half = reach(canvas.geometry, tiles);
  }

  return {
    id: room.id,
    picture,
    // Entering the same room again makes it anew.
    stale: () => engine.getObjectRoom(room.id) !== real,
    // Fits it in `width` by `height` pixels. `zoom` 1 shows all of the room, `pan` is in pixels. The client draws it.
    update(width, height, { turn, zoom, pan }) {
      if (canvas._canvasWidth !== width || canvas._canvasHeight !== height) canvas.initialize(width, height);
      const fit = () => Math.min(width / (half.x * 2), height / (half.y * 2)) * zoom;
      if (!shape) frame(turn, 64);
      // Far away the small pictures look better than the large ones made smaller.
      const full = shape.endsWith(" 64") ? fit() : fit() / 2;
      frame(turn, full <= 0.5 ? 32 : 64);
      copyObject(real, copy);
      mirror(engine, room.id, HOUSE, made, turn);
      const scale = fit();
      if (canvas.scale !== scale) canvas.setScale(scale);
      canvas.screenOffsetX = Math.round(width / 2 + pan.x - (width / 2) * scale);
      canvas.screenOffsetY = Math.round(height / 2 + pan.y - (height / 2) * scale);
    },
    // The tile at a place in the picture, or null.
    tileAt(x, y) {
      const point = { x: (x - canvas.screenOffsetX) / canvas.scale - canvas._canvasWidth / 2, y: (y - canvas.screenOffsetY) / canvas.scale - canvas._canvasHeight / 2 };
      return tileAt(canvas.geometry, tiles, point);
    },
    dispose: () => engine.disposeRoom(HOUSE),
  };
}

// Puts a tile of the room you are in in the middle of your screen.
function lookAt({ x, y, z }) {
  const { engine, room } = ext.game;
  const canvas = engine.getActiveRoomActiveCanvas();
  const point = canvas.geometry.getScreenPoint(vector(x, y, z));
  canvas.screenOffsetX = Math.round(canvas._canvasWidth / 2 - (point.x + canvas._canvasWidth / 2) * canvas.scale);
  canvas.screenOffsetY = Math.round(canvas._canvasHeight / 2 - (point.y + canvas._canvasHeight / 2) * canvas.scale);
  engine.syncRoomCameraLocationToCanvasOffset(room.id, canvas);
}

ext.parts = { ...ext.parts, build, lookAt, tilesOf, tileAt, aim, HOUSE };
