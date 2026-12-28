const ext = oc.extension();

const FLOOR = 10;
const WALL = 20;

// The furni under a click in the room, or null.
function furniAt(canvas, x, y) {
  const [front] = canvas.getRoomObjectsAtPoint(x, y, 0);
  const category = front && ext.game.engine.getRoomObjectCategory(front.getType());
  const list = category === FLOOR ? ext.game.room?.furni : category === WALL ? ext.game.room?.wallItems : null;
  return list?.find((each) => each.id === front.getId()) ?? null;
}

// While `picking.on`, the next click on a furni goes to `run`.
const picking = ext.state({ on: false });
function pickFurni(run) {
  // Before the client looks at the click, so that the furni is not used and nobody walks.
  ext.wrap("RoomSpriteCanvas", "handleMouseEvent", function (next, x, y, type, alt, ctrl, shift, down) {
    const { engine } = ext.game;
    const mine = picking.on && type === "click" && !alt && !ctrl && !shift && this === engine.getActiveRoomActiveCanvas() && (engine.getSelectedObjectData(engine.activeRoomId)?.operation ?? "OBJECT_UNDEFINED") === "OBJECT_UNDEFINED";
    const picked = mine && furniAt(this, x, y);
    if (!picked) return next(x, y, type, alt, ctrl, shift, down);
    picking.on = false;
    ext.guard(() => run(picked), "a click on a furni")();
    return true;
  });
  ext.listen(window, "keydown", (event) => event.key === "Escape" && (picking.on = false), { capture: true });
  ext.game.on("roomLeave", () => (picking.on = false));
}
const togglePicking = () => (picking.on = !picking.on && Boolean(ext.game.room));
const pickButton = () => [picking.on ? "Stop picking" : "Pick in room", togglePicking];

ext.parts = { ...ext.parts, picking, pickFurni, pickButton };
