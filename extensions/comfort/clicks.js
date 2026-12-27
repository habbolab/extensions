const ext = oc.extension();
const { options, USER, FLOOR, WALL, engine, hideFurni } = ext.parts;

const NOTHING = "OBJECT_UNDEFINED";
const isPress = (type) => type === "click" || type === "doubleClick" || type === "mouseDown";
let eaten = null;
let turning = false;

const isPlacing = () => (engine().getSelectedObjectData(engine().activeRoomId)?.operation ?? NOTHING) !== NOTHING;
// One click comes by for everything under the mouse, from front to back, with the same event id.
ext.wrap("RoomObjectEventHandler", "processRoomCanvasMouseEvent", function (next, event, object, geometry) {
  if (!event || !object || !isPress(event.type) || engine().getActiveRoomIsPlayingGame() || isPlacing()) return next(event, object, geometry);
  if (eaten !== null && event.eventId === eaten) return;
  const { altKey, ctrlKey, shiftKey } = event;
  const category = engine().getRoomObjectCategory(object.getType());
  const alt = altKey && !ctrlKey && !shiftKey;
  if (options.through && category === USER) {
    if (!alt) return;
    return next(Object.create(event, { altKey: { value: false } }), object, geometry);
  }
  if (options.furni && altKey && shiftKey && !ctrlKey) {
    if (category === USER) return;
    if (category === FLOOR || category === WALL) {
      if (event.type === "mouseDown") return;
      eaten = event.eventId;
      return hideFurni(object.getId(), category === WALL);
    }
  }
  turning = options.turn && alt && event.type === "click";
  try {
    return next(event, object, geometry);
  } finally {
    turning = false;
  }
});
ext.wrap("RoomObjectEventHandler", "walkTo", function (next, x, y) {
  if (!turning) return next(x, y);
  ext.packets.send("LookTo", { locX: x, locY: y });
});

let choosing = false;
ext.wrap("RoomObjectEventHandler", "setSelectedAvatar", function (next, ...args) {
  choosing = true;
  try {
    return next(...args);
  } finally {
    choosing = false;
  }
});
ext.packets.intercept("out", "LookTo", (message) => choosing && options.still && message.block());
