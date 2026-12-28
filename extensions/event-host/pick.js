const ext = oc.extension();

const NOTHING = "OBJECT_UNDEFINED";
const picking = ext.state({ on: false });
let chosen = () => {};
let again = false;

const stopPicking = () => (picking.on = false);
// The next click on somebody goes to run; with stay, every click until it is stopped.
function pickUser(run, stay = false) {
  chosen = run;
  again = stay;
  picking.on = true;
}
ext.listen(window, "keydown", (event) => event.key === "Escape" && stopPicking(), { capture: true });
ext.game.on("roomLeave", stopPicking);

// Before the client looks at the click, so nobody is walked to or chosen. A room that is dragged does not get here.
ext.wrap("RoomSpriteCanvas", "handleMouseEvent", function (next, x, y, type, alt, ctrl, shift, down) {
  const { engine } = ext.game;
  const mine = picking.on && type === "click" && !alt && !ctrl && !shift && this === engine.getActiveRoomActiveCanvas();
  if (!mine || (engine.getSelectedObjectData(engine.activeRoomId)?.operation ?? NOTHING) !== NOTHING) return next(x, y, type, alt, ctrl, shift, down);
  const [front] = this.getRoomObjectsAtPoint(x, y, 0);
  const user = front?.getType() === "user" && ext.game.room.users.find(({ index, kind }) => kind === "user" && index === front.getId());
  if (!user) return next(x, y, type, alt, ctrl, shift, down);
  if (!again) stopPicking();
  ext.guard(() => chosen(user), "a click on somebody")();
  return true;
});

ext.parts = { ...ext.parts, picking, pickUser, stopPicking };
