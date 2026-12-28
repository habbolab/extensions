const ext = oc.extension();
const { SIDE, heightOf, wallAt, furni, wallFurni } = ext.parts;

// An id the client keeps for rooms of its own, which no hotel room has.
const ROOM = 2147418112 + 64100;
const FLOOR = 10;
const WALL = 20;

const vector = (x, y = 0, z = 0) => new (oc.class("Vector3d"))(x, y, z);
const variable = (name) => oc.class("RoomObjectVariableEnum")[name];
const engine = () => ext.game.engine;

// Everything drawn here, so that the client hears nothing of it: no clicks, no sounds.
const objects = new Set();
ext.wrap("RoomEngine", "roomObjectEventHandler", function (next, event) {
  if (!objects.has(event?.object)) return next(event);
});
// The files of a furni can come after it was made.
const arrivals = new Set();
ext.wrap("RoomEngine", "objectInitialized", function (next, roomIdentifier, id, category) {
  next(roomIdentifier, id, category);
  if (String(roomIdentifier) === String(ROOM)) ext.setTimeout(() => arrivals.forEach((run) => run()), 0);
});

const dataOf = (item) => (item.wall ? wallFurni : furni)(item.name);
function typeOf(item) {
  const data = dataOf(item);
  if (!data) return null;
  const type = item.wall ? engine().getWallItemType(data.id, item.name === "poster" ? String(item.state) : "") : engine().getFurnitureType(data.id);
  return type ? { data, type } : null;
}

function planes(plan) {
  const parser = new (oc.class("RoomPlaneParser"))();
  parser.initializeTileMap(SIDE, SIDE);
  plan.map.forEach((row, y) => [...row].forEach((tile, x) => tile !== "x" && parser.setTileHeight(x, y, parseInt(tile, 36))));
  const { x, y } = plan.door;
  const doorZ = heightOf(plan.map, x, y);
  parser.initializeFromTileData(-1);
  if (doorZ !== null) parser.setTileHeight(x, y, doorZ + parser.wallHeight);
  return { parser, doorZ };
}
// Where the opening is drawn: half a tile on, along the wall it is in.
function doorway({ map, door: { x, y } }, z) {
  const none = (dx, dy) => heightOf(map, x + dx, y + dy) === null;
  const down = none(0, -1) && none(-1, 0) && none(1, 0);
  return down ? { x, y: y + 0.5, z, dir: 180 } : { x: x + 0.5, y, z, dir: 90 };
}

// The room of a plan, drawn by the client itself in a room only you have. Its floor is fixed: another floor is another room.
function open(plan, middle) {
  const { parser, doorZ } = planes(plan);
  const xml = parser.getXML();
  if (doorZ !== null) xml.appendChildElement("doors").appendChildElement("door", doorway(plan, doorZ));
  engine().disposeRoom(ROOM);
  engine().initializeRoom(ROOM, xml);
  if (!engine().getRoom(ROOM)) return null;
  const legacy = engine().getRoomInstanceData(ROOM).legacyGeometry;
  legacy.initialize(SIDE, SIDE, parser.floorHeight);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) legacy.setTileHeight(x, y, parser.getTileHeight(x, y));

  const canvasId = engine()._activeRoomActiveCanvas;
  engine().createRoomCanvas(ROOM, canvasId, 64, 64, 64);
  const canvas = engine().getRoomCanvas(ROOM, canvasId);
  const picture = canvas.displayObject;
  canvas.mouseListener = null;
  picture.mouseEnabled = false;
  picture.mouseChildren = false;
  canvas.useMask = true;
  // The client leaves out what is off the canvas at full size, and this view can be smaller.
  canvas.skipSpriteVisibilityChecking();
  canvas.geometry.direction = vector(-135, 30);
  canvas.geometry.setDepthVector(vector(-135, 0.5));
  canvas.geometry.adjustLocation(vector(middle.x, middle.y, 0), 30);

  // key: "floor 3" -> { object, sig, category, key }
  const made = new Map();
  const drop = (key) => {
    const found = made.get(key);
    if (!found) return;
    objects.delete(found.object);
    engine().getRoom(ROOM)?.disposeObject(found.id, found.category);
    made.delete(key);
  };
  function make(key, id, item) {
    const category = item.wall ? WALL : FLOOR;
    const sig = `${category} ${item.name} ${item.name === "poster" ? item.state : ""}`;
    if (made.get(key)?.sig === sig) return made.get(key).object;
    drop(key);
    const found = typeOf(item);
    const object = found && engine().createObject(String(ROOM), id, found.type, category);
    if (!object) return null;
    objects.add(object);
    made.set(key, { object, sig, category, id });
    const model = object.getModelController();
    model.setNumber(variable("FURNITURE_COLOR"), item.wall ? engine().getWallItemColorIndex(found.data.id) : engine().getFurnitureColorIndex(found.data.id));
    model.setNumber(variable("FURNITURE_TYPE_ID"), found.data.id);
    return object;
  }
  function place(object, item, alpha = 1) {
    const variableOfAlpha = variable("FURNITURE_ALPHA_MULTIPLIER");
    // Held furni that the pointer has not brought anywhere yet is not seen.
    if (item.wall ? !item.at : item.x === undefined) return void object.getModelController().setNumber(variableOfAlpha, 0);
    if (item.wall) {
      const spot = wallAt(item.at);
      const at = spot && legacy.getLocation(spot.wx, spot.wy, spot.lx, spot.ly, spot.side);
      if (!at) return;
      object.setLocation(at);
      object.setDirection(vector(legacy.getDirection(spot.side)));
    } else {
      object.setLocation(vector(item.x, item.y, item.z));
      object.setDirection(vector(item.dir * 45));
    }
    object.setState(item.state, 0);
    object.getModelController().setNumber(variableOfAlpha, alpha);
  }

  // How big the room is at full size, walls included.
  const size = { x: 0, y: 0 };
  plan.map.forEach((row, y) => [...row].forEach((tile, x) => {
    if (tile === "x") return;
    for (const [dx, dy] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]]) {
      const point = canvas.geometry.getScreenPoint(vector(x + dx, y + dy, parseInt(tile, 36)));
      if (!point) continue;
      size.x = Math.max(size.x, Math.abs(point.x) * 2);
      size.y = Math.max(size.y, Math.abs(point.y) * 2);
    }
  }));

  const toView = (x, y) => ({ x: (x - canvas.screenOffsetX) / canvas.scale - canvas._canvasWidth / 2, y: (y - canvas.screenOffsetY) / canvas.scale - canvas._canvasHeight / 2 });
  // The tile under a point of the view at a height, floor or not.
  const tileOnPlane = (x, y, z) => {
    const at = canvas.geometry.getPlanePosition(toView(x, y), vector(0, 0, z), vector(1, 0, 0), vector(0, 1, 0));
    return at && { x: Math.round(at.x), y: Math.round(at.y) };
  };

  return {
    picture,
    parser,
    legacy,
    dispose() {
      for (const key of [...made.keys()]) drop(key);
      engine()?.disposeRoom(ROOM);
    },
    look({ wall, floor, landscape, hidden }) {
      engine().updateObjectRoom(ROOM, floor, wall, landscape);
      engine().updateObjectRoomVisibilities(ROOM, !hidden);
    },
    // Shows these furni and no others. held: one more that follows the pointer.
    show(items, picked, held) {
      const seen = new Set();
      const show = (key, id, item, alpha) => {
        const object = make(key, id, item);
        if (!object) return;
        seen.add(key);
        place(object, item, alpha);
      };
      for (const item of items) show(`item ${item.id}`, item.id, item, picked && item.id !== picked ? 0.85 : 1);
      if (held) show(`held ${held.wall ? "wall" : "floor"}`, 1_000_000, held, 0.5);
      for (const key of [...made.keys()]) if (!seen.has(key)) drop(key);
    },
    sizeOf(item) {
      const object = item.id !== undefined && made.get(`item ${item.id}`)?.object;
      return (object && object.getModel().getNumber(variable("FURNITURE_SIZE_Z"))) || 0;
    },
    hasState(item, state) {
      const object = made.get(`item ${item.id}`)?.object;
      return Boolean(object?.getVisualization()?._data?.hasAnimation?.(64, state));
    },
    // The ways a furni can stand, in steps of 45 degrees.
    directionsOf(item) {
      const object = made.get(`item ${item.id}`)?.object ?? made.get("held floor")?.object;
      const degrees = object?.getModel().getNumberArray(variable("FURNITURE_ALLOWED_DIRECTIONS"));
      return degrees?.length ? degrees.map((each) => Math.round(each / 45) % 8) : [0, 2, 4, 6];
    },
    update(width, height, { zoom, pan }) {
      if (canvas._canvasWidth !== width || canvas._canvasHeight !== height) canvas.initialize(width, height);
      // Auto is full size when all of it fits, with its walls, and half size otherwise.
      const wanted = zoom || (size.x <= width && size.y * 1.5 <= height ? 1 : 0.5);
      // Newer furni has no small pictures, so half size is the large ones made smaller.
      const scale = wanted;
      if (canvas.scale !== scale) canvas.setScale(scale);
      canvas.screenOffsetX = Math.round(width / 2 + pan.x - (width / 2) * scale);
      // The walls stand above the floor, so the floor sits below the middle.
      canvas.screenOffsetY = Math.round(height / 2 + pan.y - (height / 2) * scale) + Math.round(height / 12);
    },
    // The floor tile at a point, the highest first as that one is in front.
    tileAt(x, y) {
      for (let z = 35; z >= 0; z--) {
        const tile = tileOnPlane(x, y, z);
        if (tile && heightOf(plan.map, tile.x, tile.y) === z) return tile;
      }
      return null;
    },
    tileOnPlane,
    // The furni in front at a point: its id in the plan.
    itemAt(x, y) {
      for (const object of canvas.getRoomObjectsAtPoint(x, y, 0))
        for (const [key, each] of made) if (each.object === object && key.startsWith("item ")) return each.id;
      return null;
    },
    // Where on a wall a wall item of the held kind hangs at a point, as the hotel writes it.
    wallSpot(x, y) {
      const object = made.get("held wall")?.object;
      if (!object) return null;
      const point = toView(x, y);
      for (let at = 0; at < parser.planeCount; at++) {
        if (parser.getPlaneType(at) !== 2) continue;
        const direction = (parser.getPlaneNormalDirection(at).x + 90) % 360;
        // Only the walls that are turned towards you are drawn.
        if (direction < 90 || direction > 180) continue;
        const [start, wide, high] = [parser.getPlaneLocation(at), parser.getPlaneLeftSide(at), parser.getPlaneRightSide(at)];
        const on = canvas.geometry.getPlanePosition(point, start, wide, high);
        if (!on || on.x < 0 || on.x >= wide.length || on.y < 0 || on.y >= high.length) continue;
        const location = engine()._roomObjectEventHandler.validateWallItemLocation(object, start, wide, high, on.x, on.y, {});
        return location && legacy.getOldLocationString(location, direction);
      }
      return null;
    },
  };
}

ext.parts = { ...ext.parts, open, ROOM, onArrival: (run) => arrivals.add(run) };
