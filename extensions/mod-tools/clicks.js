const ext = oc.extension();
const { click, NAMES, HOW, roomName, may, people, spared, act } = ext.parts;

const NOTHING = "OBJECT_UNDEFINED";
const AGAIN = 1500;
const agreed = new Set();
let asking = false;
let last = { key: "", at: 0 };

const stop = () => {
  if (!click.to) return;
  click.to = "";
  ext.ui.toast("Clicks do nothing special any more.");
};
click.watch((key, action) => {
  // Going to another room ends the mode, and what was agreed to there ends with it.
  agreed.clear();
  if (!action) return;
  if (may(action)) ext.ui.toast(`Click somebody to ${action} them. Esc stops it.`);
  else click.to = "";
});
ext.listen(window, "keydown", (event) => event.key === "Escape" && stop(), { capture: true });

const pressed = async (person) => {
  const action = click.to;
  const same = `${action} ${person.id}`;
  if (asking || (last.key === same && Date.now() - last.at < AGAIN)) return;
  const why = spared(person);
  if (why) return ext.ui.toast(`${person.name} ${why}.`);
  // The first click asks. What is agreed to is only for this action, for as long.
  const key = `${action} ${HOW[action]()}`;
  asking = !agreed.has(key);
  try {
    const question = asking ? `${NAMES[action]} ${person.name}${HOW[action]() && ` ${HOW[action]()}`}, in ${roomName()}? The next clicks do not ask.` : "";
    if (!(await act(action, person, question))) return;
    agreed.add(key);
    last = { key: same, at: Date.now() };
  } finally {
    asking = false;
  }
};

// Before the client looks at the click, so nobody is walked to or chosen. A room that is dragged does not get here.
ext.wrap("RoomSpriteCanvas", "handleMouseEvent", function (next, x, y, type, alt, ctrl, shift, down) {
  const { engine } = ext.game;
  const mine = click.to && type === "click" && !alt && !ctrl && !shift && this === engine.getActiveRoomActiveCanvas();
  if (!mine || (engine.getSelectedObjectData(engine.activeRoomId)?.operation ?? NOTHING) !== NOTHING) return next(x, y, type, alt, ctrl, shift, down);
  const [front] = this.getRoomObjectsAtPoint(x, y, 0);
  const person = front?.getType() === "user" && people().find(({ index }) => index === front.getId());
  if (!person) return next(x, y, type, alt, ctrl, shift, down);
  pressed(person).catch((error) => ext.fail(error, "a click on somebody"));
  return true;
});
