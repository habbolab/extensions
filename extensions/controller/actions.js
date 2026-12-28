const ext = oc.extension();

// The tiles around you by direction, 0 to 7, to turn to.
const AROUND = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const QUARTER = 2;

let desktop = null;
let sitting = false;
let dancing = false;

// The client animates the zoom in the object that draws the room.
ext.wrap("RoomDesktop", "update", function (next, ...args) {
  desktop = this;
  return next(...args);
});
ext.packets.intercept("in", "UserUpdate", ({ values }) => {
  for (let at = 0; at < values.userUpdateCount; at++) {
    const update = values.getUserUpdateData(at);
    if (update?.id === ext.game.session?.ownUserRoomId) sitting = update.actions.some(({ actionType }) => actionType === "sit");
  }
});
ext.packets.intercept("in", "Dance", ({ values }) => {
  if (values.userId === ext.game.session?.ownUserRoomId) dancing = values.danceStyle > 0;
});
ext.game.on("roomLeave", () => (sitting = dancing = false));

function turn(by) {
  const { x, y, dir } = ext.game.me ?? {};
  if (x == null) return;
  const [dx, dy] = AROUND[(dir + by + 8) % 8];
  ext.packets.send("LookTo", { locX: Math.round(x) + dx, locY: Math.round(y) + dy });
}
const link = (address) => ext.ui.windowManager.context.createLinkEvent(address);
const inRoom = (run) => () => ext.game.room && run();

const ACTIONS = {
  "": ["Nothing", () => {}],
  sit: ["Sit or stand", inRoom(() => ext.game.sit(!sitting))],
  wave: ["Wave", inRoom(() => ext.game.wave())],
  dance: ["Dance or stop", inRoom(() => ext.game.dance(dancing ? 0 : 1))],
  turnLeft: ["Turn left", inRoom(() => turn(-QUARTER))],
  turnRight: ["Turn right", inRoom(() => turn(QUARTER))],
  zoomIn: ["Zoom in", inRoom(() => desktop?.zoomRoomCanvas(1))],
  zoomOut: ["Zoom out", inRoom(() => desktop?.zoomRoomCanvas(-1))],
  inventory: ["Inventory", () => link("inventory/open")],
  catalog: ["Catalog", () => link("catalog/open")],
};

ext.parts = { ...ext.parts, ACTIONS };
