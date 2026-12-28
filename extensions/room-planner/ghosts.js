const ext = oc.extension();
const { furni, wallFurni, forPhoto, leaveOut } = ext.parts;

// Furni only this screen has. They are kept apart from the furni of the room, under a category of their own, so nothing that
// lists, clicks or counts furni ever finds them.
const CATEGORY = 1010;
const ghosts = new Set();
// Every extension that draws ghosts counts on, so two never take the same one.
const nextId = () => (globalThis.openclientGhosts = (globalThis.openclientGhosts ?? 0) + 1);

const vector = (...args) => new (oc.class("Vector3d"))(...args);
const variable = (name) => oc.class("RoomObjectVariableEnum")[name];
const engine = () => ext.game.engine;

// item: { name, wall }. Returns null when the room cannot show it.
function make(roomId, item) {
  const data = (item.wall ? wallFurni : furni)(item.name);
  if (!data) return null;
  const type = item.wall ? engine().getWallItemType(data.id, "") : engine().getFurnitureType(data.id);
  const object = type && engine().createObject(engine().getRoomIdentifier(roomId), nextId(), type, CATEGORY);
  if (!object) return null;
  ghosts.add(object);
  const model = object.getModelController();
  model.setNumber(variable("FURNITURE_COLOR"), item.wall ? engine().getWallItemColorIndex(data.id) : engine().getFurnitureColorIndex(data.id));
  model.setNumber(variable("FURNITURE_TYPE_ID"), data.id);
  return object;
}
const place = (object, { x, y, z }, degrees) => {
  object.setLocation(vector(x, y, z));
  object.setDirection(vector(degrees));
};
const fade = (object, alpha) => object.getModelController().setNumber(variable("FURNITURE_ALPHA_MULTIPLIER"), alpha);
const numbers = (object, name) => object.getModel().getNumberArray(variable(name));
const directions = (object) => numbers(object, "FURNITURE_ALLOWED_DIRECTIONS") ?? [];
const tall = (object) => object.getModel().getNumber(variable("FURNITURE_SIZE_Z")) || 0;
function remove(roomId, object) {
  if (!object || !ghosts.delete(object)) return;
  engine()?.disposeObject(roomId, object.getId(), CATEGORY);
}
const isGhost = (object) => ghosts.has(object);

forPhoto(() => ghosts.size && leaveOut((object) => ghosts.has(object)));

// A ghost says nothing to the client: no clicks, no sounds, no floor holes, and it is not what stands on a tile.
ext.wrap("RoomEngine", "roomObjectEventHandler", function (next, event) {
  if (!ghosts.has(event?.object)) return next(event);
});
ext.wrap("RoomEngine", "addObjectToTileMap", function (next, roomId, object) {
  if (!ghosts.has(object)) return next(roomId, object);
});
// The files of a furni can come after it was made, and with them its height and the ways it can stand.
const arrivals = new Set();
ext.wrap("RoomEngine", "objectInitialized", function (next, roomIdentifier, id, category) {
  next(roomIdentifier, id, category);
  if (category === CATEGORY) ext.setTimeout(() => arrivals.forEach((run) => run()), 0);
});

ext.parts = { ...ext.parts, ghostly: { make, place, fade, directions, tall, remove, isGhost, onArrival: (run) => arrivals.add(run) } };
