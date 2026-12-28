const ext = oc.extension();
const { forPhoto, leaveOut } = ext.parts;

// Furni and characters only this screen has. Each lives in a category of its own, so nothing that lists, clicks or
// counts what is in the room ever finds them, and a photo for the hotel is taken without them.
const locals = new Set();
const categories = new Set();
let watching = false;

const engine = () => ext.game.engine;
const vector = (...args) => new (oc.class("Vector3d"))(...args);
const variable = (name) => oc.class("RoomObjectVariableEnum")[name];
const message = (object, name, ...args) => object.getEventHandler()?.processUpdateMessage(new (oc.class(name))(...args));
const data = () => engine()?.sessionDataManager;

function watch() {
  if (watching) return;
  watching = true;
  forPhoto(() => locals.size && leaveOut((object) => locals.has(object)));
  ext.wrap("RoomEngine", "roomObjectEventHandler", function (next, event) {
    if (!locals.has(event?.object)) return next(event);
  });
  ext.wrap("RoomEngine", "addObjectToTileMap", function (next, roomId, object) {
    if (!locals.has(object)) return next(roomId, object);
  });
  ext.wrap("RoomObjectEventHandler", "processRoomCanvasMouseEvent", function (next, event, object, geometry) {
    if (!locals.has(object)) return next(event, object, geometry);
  });
}

// A set of local things under one category. `clear` takes them all out again.
function layer(category) {
  const mine = new Map();
  let last = 0;
  categories.add(category);

  const make = (room, type) => {
    if (!type) return null;
    watch();
    engine().addObjectUpdateCategory(category);
    const object = engine().createObject(engine().getRoomIdentifier(room), ++last, type, category);
    if (!object) return null;
    locals.add(object);
    const handle = {
      object,
      room,
      at: null,
      remove() {
        if (!mine.delete(handle)) return;
        locals.delete(object);
        if (engine()?.getRoomObject(room, object.getId(), category) === object) engine().disposeObject(room, object.getId(), category);
      },
      // Where the client has it now, also while it walks.
      location: () => object.getLocation(),
      alive: () => engine()?.getRoomObject(room, object.getId(), category) === object,
    };
    mine.set(handle, object);
    return handle;
  };

  // A floor furni by its classname, such as "pillow*9".
  function furni(room, name, { x, y, z }, degrees = 90) {
    const [base, colour = 0] = name.split("*");
    const item = data()?.getFloorItemDataByName(base, Number(colour));
    const handle = item && make(room, engine().getFurnitureType(item.id));
    if (!handle) return null;
    const { object } = handle;
    const model = object.getModelController();
    model.setNumber(variable("FURNITURE_COLOR"), engine().getFurnitureColorIndex(item.id));
    model.setNumber(variable("FURNITURE_TYPE_ID"), item.id);
    handle.place = (to) => {
      handle.at = { x: to.x, y: to.y, z: to.z };
      object.setLocation(vector(to.x, to.y, to.z));
    };
    handle.face = (angle) => object.setDirection(vector(angle));
    handle.alpha = (value) => model.setNumber(variable("FURNITURE_ALPHA_MULTIPLIER"), value);
    handle.place({ x, y, z });
    handle.face(degrees);
    return handle;
  }

  // An avatar with a figure, or a pet when `type` is the name of one. `dir` is 0 to 7.
  function body(room, { type = "user", figure, gender = "M" }, at, dir = 2) {
    const handle = make(room, type);
    if (!handle) return null;
    const { object } = handle;
    const fixed = (to) => engine().fixedUserLocation(room, vector(to.x, to.y, to.z));
    let facing = dir;
    const update = (from, to) => message(object, "RoomObjectAvatarUpdateMessage", fixed(from), to && fixed(to), vector(facing * 45), facing * 45, false, 0);
    handle.place = (to, way = facing) => {
      facing = way;
      handle.at = { x: to.x, y: to.y, z: to.z };
      update(to, null);
    };
    handle.walk = (to, way = facing) => {
      facing = way;
      const from = handle.at;
      handle.at = { x: to.x, y: to.y, z: to.z };
      update(from, to);
    };
    handle.posture = (posture) => message(object, "RoomObjectAvatarPostureUpdateMessage", posture, "");
    handle.gesture = (gesture) => message(object, type === "user" ? "RoomObjectAvatarGestureUpdateMessage" : "RoomObjectAvatarPetGestureUpdateMessage", gesture);
    handle.sleep = (asleep) => message(object, "RoomObjectAvatarSleepUpdateMessage", asleep);
    handle.talk = (words = 1) => message(object, "RoomObjectAvatarChatUpdateMessage", words);
    handle.dance = (style) => message(object, "RoomObjectAvatarDanceUpdateMessage", style);
    message(object, "RoomObjectAvatarFigureUpdateMessage", figure, gender);
    handle.place(at, dir);
    return handle;
  }

  const clear = () => [...mine.keys()].forEach((handle) => handle.remove());
  ext.own(() => {
    clear();
    engine()?.removeObjectUpdateCategory(category);
  });
  return { furni, body, clear, get size() {
    return mine.size;
  } };
}

const LOW = 0.15;
const key = (x, y) => `${x},${y}`;
const NEIGHBOURS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The tiles of the room somebody could stand on: floor with nothing on it but what is flat.
// Returns { z(x, y), free(x, y), tiles: Map "x,y" to z }.
function floorOf(room = ext.game.room) {
  const heights = room && engine().getFurniStackingHeightMap(room.id);
  const plane = room && engine().getLegacyGeometry(room.id);
  const tiles = new Map();
  if (heights && plane) {
    const taken = new Set();
    const category = oc.class("RoomObjectCategoryEnum").OBJECT_CATEGORY_FURNITURE;
    for (const item of room.furni) {
      const size = data()?.getFloorItemData(item.typeId);
      const tall = engine().getRoomObject(room.id, item.id, category)?.getModel()?.getNumber(variable("FURNITURE_SIZE_Z"));
      // Unknown height counts as something in the way.
      if (tall <= LOW) continue;
      const turned = item.dir % 4 === 2;
      const [wide, long] = [(turned ? size?.tileSizeY : size?.tileSizeX) || 1, (turned ? size?.tileSizeX : size?.tileSizeY) || 1];
      for (let a = 0; a < wide; a++) for (let b = 0; b < long; b++) taken.add(key(item.x + a, item.y + b));
    }
    for (let y = 0; y < heights.height; y++)
      for (let x = 0; x < heights.width; x++)
        if (!taken.has(key(x, y)) && heights.validateLocation(x, y, 1, 1, 0, 0, 0, 0, true)) tiles.set(key(x, y), plane.getTileHeight(x, y));
  }
  return { tiles, z: (x, y) => tiles.get(key(x, y)) ?? 0, free: (x, y) => tiles.has(key(x, y)) };
}

// The largest stretch of free tiles of one height that are next to each other, as a set of "x,y".
function largest({ tiles }) {
  const seen = new Set();
  let best = new Set();
  for (const [start, height] of tiles) {
    if (seen.has(start)) continue;
    const area = new Set([start]);
    seen.add(start);
    for (const at of area) {
      const [x, y] = at.split(",").map(Number);
      for (const [a, b] of NEIGHBOURS) {
        const next = key(x + a, y + b);
        if (!seen.has(next) && tiles.get(next) === height) {
          seen.add(next);
          area.add(next);
        }
      }
    }
    if (area.size > best.size) best = area;
  }
  return best;
}

ext.parts = { ...ext.parts, layer, floorOf, largest };
