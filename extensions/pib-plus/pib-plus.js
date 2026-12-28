const ext = oc.extension();
const { settings } = ext;
const Vector3d = oc.class("Vector3d");
const MouseEvent = oc.class("RoomObjectMouseEvent");
const TileEvent = oc.class("RoomObjectTileMouseEvent");
const WALL_ITEM = oc.class("RoomObjectCategoryEnum")?.OBJECT_CATEGORY_WALLITEM ?? 20;
const CLICK_THROUGH = "furniture_wired_click_through";
const LEFT = 90;
const RIGHT = 180;

let direction = LEFT;
let moving = null;
let clickThrough = null;

const restoreClicks = () => {
  clickThrough?.item.getModelController()?.setNumber(CLICK_THROUGH, clickThrough.before);
  clickThrough = null;
};

const letClicksThrough = (item) => {
  if (clickThrough?.item === item) return;
  restoreClicks();
  clickThrough = { item, before: item.getModel()?.getNumber(CLICK_THROUGH) ?? 0 };
  item.getModelController()?.setNumber(CLICK_THROUGH, 1);
};

const underCursor = (x, y, z) => {
  const along = direction === LEFT ? x : y;
  const shift = Math.round(along - 0.5) + 0.5 - along;
  return new Vector3d(x + shift, y + shift, z + shift);
};

const cursorPoint = (engine, event, roomId) => {
  if (event instanceof TileEvent) return [event.tileX, event.tileY, event.tileZ];
  if (Object.getPrototypeOf(event ?? {}) !== MouseEvent?.prototype) return null;
  const canvas = engine.getRoomCanvas(roomId, engine._activeRoomActiveCanvas);
  const geometry = engine.getRoomGeometry(roomId);
  const mouse = canvas?._mouseLocation;
  if (!mouse || !geometry) return null;
  const screen = { x: mouse.x - canvas._canvasWidth / 2, y: mouse.y - canvas._canvasHeight / 2 };
  const floor = geometry.getPlanePosition(screen, new Vector3d(0, 0, 0), new Vector3d(1, 0, 0), new Vector3d(0, 1, 0));
  return floor ? [floor.x, floor.y, 0] : null;
};

const put = (handler, engine, roomId, selected, point, placing) => {
  let item = engine.getRoomObject(roomId, selected.id, selected.category);
  if (!item && placing) {
    engine.addObjectWallItem(roomId, selected.id, selected.typeId, selected.loc ?? new Vector3d(), selected.dir ?? new Vector3d(), 0, selected.instanceData ?? "", 0);
    item = engine.getRoomObject(roomId, selected.id, selected.category);
  }
  if (!item) return false;
  if (moving?.selected.id !== selected.id) direction = item.getDirection()?.x === RIGHT ? RIGHT : LEFT;
  moving = { handler, engine, roomId, selected, point, placing };
  item.setLocation(underCursor(...point));
  item.setDirection(new Vector3d(direction));
  handler.setObjectAlphaMultiplier(item, 1);
  letClicksThrough(item);
  engine.setObjectMoverIconSpriteVisible(false);
  engine.updateObjectRoomWindow(roomId, selected.id, true);
  return true;
};

const follow = (handler, event, roomId, placing) => {
  if (!settings.on) return false;
  const selected = handler.getSelectedObjectData(roomId);
  if (selected?.category !== WALL_ITEM) return false;
  const engine = handler._roomEngine;
  const point = cursorPoint(engine, event, roomId);
  if (!point) return false;
  return put(handler, engine, roomId, selected, point, placing);
};

for (const method of ["handleObjectMove", "handleObjectPlace"])
  ext.wrap("RoomObjectEventHandler", method, function (next, event, roomId) {
    if (follow(this, event, roomId, method === "handleObjectPlace")) return;
    moving = null;
    restoreClicks();
    next(event, roomId);
  });

ext.wrap("RoomObjectEventHandler", "resetSelectedObjectData", function (next, roomId) {
  moving = null;
  restoreClicks();
  return next(roomId);
});
ext.own(restoreClicks);

// In a photo, what follows the pointer is where the hotel has it, or not there yet.
ext.parts.forPhoto((engine) => {
  if (!moving) return;
  const { selected, roomId, placing } = moving;
  const item = engine.getRoomObject(roomId, selected.id, selected.category);
  if (!item) return;
  const hole = () => engine.updateObjectRoomWindow(roomId, selected.id, true);
  if (placing) {
    engine.updateObjectRoomWindow(roomId, selected.id, false);
    const shown = ext.parts.leaveOut((object) => object === item);
    return () => {
      shown();
      hole();
    };
  }
  const copy = ({ x, y, z }) => new Vector3d(x, y, z);
  const [at, facing] = [copy(item.getLocation()), copy(item.getDirection())];
  const set = (location, direction) => {
    item.setLocation(location);
    item.setDirection(direction);
    hole();
  };
  set(selected.loc, selected.dir);
  return () => set(at, facing);
});

ext.listen(globalThis, "keydown", (event) => {
  if (event.key.toLowerCase() !== "r" || event.ctrlKey || event.altKey || event.metaKey || !settings.on || !moving) return;
  if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return;
  if (moving.handler.getSelectedObjectData(moving.roomId)?.id !== moving.selected.id) return void (moving = null);
  event.preventDefault();
  event.stopPropagation();
  direction = direction === LEFT ? RIGHT : LEFT;
  const { handler, engine, roomId, selected, point, placing } = moving;
  put(handler, engine, roomId, selected, point, placing);
}, true);

const toggle = () => {
  settings.on = !settings.on;
  ext.ui.toast(settings.on ? "On: wall items go anywhere in the room. R turns them." : "Off: wall items stay on the walls.");
};

ext.ui.command(":pib", toggle);
ext.ui.menu("PIB+", toggle);
