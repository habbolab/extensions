const ext = oc.extension();
const { ghostly, planState, hover, drop, release, pickPlanned, idOf, view } = ext.parts;

const TILE_OR_WALL = (event) => event.tileXAsInt !== undefined || event.wallLocation !== undefined;
// Furni is only held while the window is there to stop it.
const holding = () => {
  if (planState.held && !view.isOpen) release();
  return Boolean(planState.held);
};
// The window can be closed with no pointer in the room to notice.
ext.setInterval(holding, 500);

// While furni is held, the pointer places it and nothing in the room is used, walked to or moved.
ext.wrap("RoomObjectEventHandler", "handleRoomObjectMouseEvent", function (next, event, roomId) {
  if (!holding() || roomId !== planState.room) return next(event, roomId);
  const { type } = event;
  const names = oc.class("RoomObjectMouseEvent");
  if (type === names.ROOM_OBJECT_MOUSE_MOVE && TILE_OR_WALL(event)) hover(event);
  if (type === names.ROOM_OBJECT_MOUSE_DOWN) return;
  if (type === names.ROOM_OBJECT_MOUSE_CLICK) return void (TILE_OR_WALL(event) && drop(event));
  next(event, roomId);
});

// A ghost lets the pointer through. With the window open, a click on one picks it instead of walking there.
ext.wrap("RoomObjectEventHandler", "processRoomCanvasMouseEvent", function (next, event, object, geometry) {
  const click = event?.type === "click" || event?.type === "doubleClick";
  if (ghostly.isGhost(object)) {
    const id = idOf(object);
    if (event?.type !== "click" || holding() || !view.isOpen || id === undefined) return;
    pickPlanned(id);
    view.go("plan");
    // The floor under it has had its click.
    this.setMouseEventId(0, "click", event.eventId);
    return;
  }
  if (click && holding() && object?.getType() !== "room") return;
  next(event, object, geometry);
});
