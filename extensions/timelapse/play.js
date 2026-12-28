const ext = oc.extension();
const { FLOOR, WALL, roomId, onVisit, apply, stateAt, changesBetween, forPhoto } = ext.parts;

// Ids of the copies that are shown, far below any id the hotel or the client uses.
const LOCAL = -1_500_000_000;
const TICK = 100;

const replay = ext.state({ on: false, playing: false, at: 0, total: 0 });
const speed = ext.state({ steps: 5 }, { persist: true });
let show = null;
let photo = false;

const isLocal = (id) => id <= LOCAL;
const canvas = () => ext.game.engine.getActiveRoomActiveCanvas();

// The real furni is only left out of the drawing (in a photo the copies are instead), the copies are not there for the mouse or for anybody who asks.
const hide = () => [
  ext.wrap("RoomSpriteCanvas", "renderObject", function (next, object, id, ...rest) {
    const category = ext.game.engine.getRoomObjectCategory(object.getType());
    const furni = category === FLOOR || category === WALL;
    const left = furni && (photo ? isLocal(object.getId()) : object.getId() >= 0 && this === canvas());
    if (!left) return next(object, id, ...rest);
    this._roomObjectCache?.removeObjectCache(id);
    return 0;
  }),
  ext.wrap("RoomEngine", "getRoomObjects", (next, ...args) => next(...args).filter((object) => !isLocal(object.getId()))),
  ext.wrap("RoomObjectEventHandler", "processRoomCanvasMouseEvent", (next, event, object, geometry) =>
    object && isLocal(object.getId()) ? undefined : next(event, object, geometry)),
];

const Vector = (...at) => new (oc.class("Vector3d"))(...at);
// What a furni that is still there looks like beyond its state, such as its colours.
const looks = (id) => {
  const model = ext.game.engine.getRoomObject(show.room, id, FLOOR)?.getModel();
  const data = model && oc.class("StuffDataFactory").getStuffDataWrapperForType(model.getNumber("furniture_data_format"));
  data?.initializeFromRoomObjectModel(model);
  return data ?? null;
};
function put(key, item) {
  const { engine } = ext.game;
  const wall = key < 0;
  const category = wall ? WALL : FLOOR;
  let id = show.ids.get(key);
  if (show.shown[key]) {
    if (wall) engine.disposeObjectWallItem(show.room, id);
    else engine.disposeObjectFurniture(show.room, id);
  }
  apply(show.shown, key, item);
  if (!item) return;
  if (!id) show.ids.set(key, (id = LOCAL - show.ids.size));
  const [type, x, y, z, dir, state, data] = item;
  if (wall) engine.addObjectWallItem(show.room, id, type, Vector(x, y, z), Vector(dir), state, data, 0, 0, "", -1, false);
  else engine.addObjectFurniture(show.room, id, type, Vector(x, y, z), Vector(dir), state, looks(key), NaN, -1, 0, 0, "", false, false);
  engine.getRoomObject(show.room, id, category);
}

forPhoto((engine) => {
  if (!show) return;
  // A copy of a window cuts its hole in the wall too.
  const windows = [...show.ids].filter(([key]) => key < 0 && show.shown[key]).map(([, id]) => id);
  const holes = (on) => windows.forEach((id) => engine.updateObjectRoomWindow(show.room, id, on));
  photo = true;
  holes(false);
  return () => {
    photo = false;
    holes(true);
  };
});

function seek(at) {
  if (!show) return;
  const to = Math.max(0, Math.min(Math.round(at), show.history.events.length));
  const steps = to >= replay.at ? show.history.events.slice(replay.at, to).map(([, key, item]) => [key, item]) : changesBetween(show.shown, stateAt(show.history, to));
  for (const [key, item] of steps) put(key, item);
  replay.at = to;
  if (to === replay.total) replay.playing = false;
}
function stop() {
  if (!show) return;
  const { engine } = ext.game;
  for (const key of Object.keys(show.shown)) put(Number(key), null);
  for (const undo of show.undo) undo();
  engine.refreshTileObjectMap(show.room, "timelapse");
  show = null;
  Object.assign(replay, { on: false, playing: false, at: 0, total: 0 });
}
function start(history, at = 0) {
  stop();
  if (!ext.game.room) return;
  show = { room: roomId(), history, shown: {}, ids: new Map(), undo: hide(), carry: 0 };
  Object.assign(replay, { on: true, at: 0, total: history.events.length });
  for (const [key, item] of Object.entries(history.base)) put(Number(key), item);
  seek(at);
}
// From the start again once it is over.
function play() {
  if (!show) return;
  if (replay.at === replay.total) seek(0);
  replay.playing = replay.total > 0;
}
const pause = () => (replay.playing = false);

ext.setInterval(() => {
  if (!show || !replay.playing) return;
  show.carry += (speed.steps * TICK) / 1000;
  const steps = Math.floor(show.carry);
  if (!steps) return;
  show.carry -= steps;
  seek(replay.at + steps);
}, TICK);
onVisit((named) => !named && stop());
ext.packets.intercept("out", "Quit", stop);
ext.on("disconnect", stop);
ext.own(stop);

ext.parts = { ...ext.parts, replay, speed, start, play, pause, seek, stop, shownHistory: () => show?.history };
