const ext = oc.extension();
const { npcs } = ext.parts;

// `pick` waits for one click: on a tile or on a furni.
const pick = ext.state({ what: "" });
let picked = null;
const ask = (what, run) => {
  picked = run;
  pick.what = what;
};
const cancel = () => ask("", null);
const heard = { npc: null, furni: null };

const categories = () => oc.class("RoomObjectCategoryEnum");
// A character says nothing to the client: no sounds, no cursor, no selection.
ext.wrap("RoomEngine", "roomObjectEventHandler", function (next, event) {
  if (npcs.idOf(event?.object) === undefined) return next(event);
});

// A click on a character talks to it, and reaches neither the floor nor the furni behind it.
ext.wrap("RoomObjectEventHandler", "processRoomCanvasMouseEvent", function (next, event, object, geometry) {
  const id = npcs.idOf(object);
  if (id === undefined) return next(event, object, geometry);
  if (!event || !["click", "doubleClick"].includes(event.type) || pick.what) return;
  const { OBJECT_CATEGORY_ROOM: floor, OBJECT_CATEGORY_UNDEFINED: rest } = categories();
  if (this.getMouseEventId(rest, event.type) === event.eventId) return;
  this.setMouseEventId(floor, event.type, event.eventId);
  this.setMouseEventId(rest, event.type, event.eventId);
  if (event.type === "click") heard.npc?.(id);
});

const furniOf = (event) => {
  const category = ext.game.engine.getRoomObjectCategory(event.objectType ?? "");
  const { OBJECT_CATEGORY_FURNITURE: floor, OBJECT_CATEGORY_WALLITEM: wall } = categories();
  const items = category === floor ? ext.game.room?.furni : category === wall ? ext.game.room?.wallItems : null;
  return items?.find((item) => item.id === event.objectId);
};

// One click reaches a furni and then the floor under it: a click that picked something ends there.
let taken = null;
ext.wrap("RoomObjectEventHandler", "handleRoomObjectMouseEvent", function (next, event, roomId) {
  if (taken && event.eventId === taken) return;
  const names = oc.class("RoomObjectMouseEvent");
  const click = event.type === names.ROOM_OBJECT_MOUSE_CLICK;
  if (!pick.what) {
    const item = click && furniOf(event);
    if (item) heard.furni?.(item);
    return next(event, roomId);
  }
  // While something is being picked, the click does nothing else.
  if (event.type === names.ROOM_OBJECT_MOUSE_DOWN) return;
  if (!click) return next(event, roomId);
  // Furni that stands on a tile stands for it, so somebody can be put on a chair.
  const item = furniOf(event);
  const tile = event.tileXAsInt === undefined ? item : { x: event.tileXAsInt, y: event.tileYAsInt };
  const chosen = pick.what === "tile" ? tile : item;
  if (!chosen || (pick.what === "tile" && chosen.x === undefined)) return;
  const run = picked;
  cancel();
  taken = event.eventId;
  ext.guard(() => run(chosen), "picking in the room")();
});

ext.parts = { ...ext.parts, pick, ask, cancel, heard };
