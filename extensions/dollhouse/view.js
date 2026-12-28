const ext = oc.extension();
const { View, xml, roomId, roomName, onVisit, build, lookAt } = ext.parts;
const { node, menu, well, action } = xml;

const ZOOMS = [[1, "Whole room"], [1.5, "Zoom 150%"], [2, "Zoom 200%"], [3, "Zoom 300%"]];
// Ten times a second is enough for somebody walking.
const EVERY = 100;
// A press that moves less than this is a click.
const SLIP = 4;

const options = ext.state({ turn: 0, zoom: 1 }, { persist: true });
const pan = { x: 0, y: 0 };
let house = null;
let timer = null;
let press = null;

// The client keeps its cinematic camera with the view of the room.
let desktop = null;
ext.wrap("RoomDesktop", "update", function (next, ...args) {
  desktop = this;
  return next(...args);
});

// Why there is no miniature now: in a game or in the dark it would show more than your screen does.
function off() {
  if (!ext.game.room) return "";
  if (ext.game.engine.getActiveRoomIsPlayingGame()) return "Not during a game";
  const cinema = desktop?._cinematicController;
  return cinema?._isCinematicActive || cinema?._darkness?.opacity ? "Not during a cinematic" : "";
}

// The window lets go of the picture before the room it is drawn from goes.
function drop() {
  // A window cannot be given nothing, so the picture is taken out of it.
  house?.picture.parent?.removeChild(house.picture);
  house?.dispose();
  house = null;
}
function close() {
  timer?.();
  timer = null;
  drop();
}
ext.own(close);

// Keeps the miniature up to date while the window is open; closed, there is none at all.
function tick() {
  if (!view.isOpen) return close();
  const element = view.find("house");
  const why = off();
  if (house && (house.id !== roomId() || house.stale() || why)) drop();
  if (!house && roomId() && !why) house = build();
  element.visible = Boolean(house);
  view.show("empty", !house);
  view.write("empty", why || "No room");
  if (!house) return;
  house.update(element.width, element.height, { ...options, pan });
  // The window throws its contents away with itself.
  if (element.getDisplayObject() !== house.picture) element.setDisplayObject(house.picture);
}

function open() {
  tick();
  timer ??= ext.setInterval(tick, EVERY);
}

const centre = () => Object.assign(pan, { x: 0, y: 0 });
onVisit((named) => !named && centre());

function listen(view) {
  const Mouse = oc.class("WindowMouseEvent");
  const on = (type, run) => view.find("touch").addEventListener(type, ext.guard(run, "the dollhouse"));
  on(Mouse.DOWN, ({ localX, localY }) => (press = { x: localX, y: localY, from: { ...pan }, moved: false }));
  on(Mouse.MOVE, ({ localX, localY }) => {
    if (!press) return;
    const [x, y] = [localX - press.x, localY - press.y];
    press.moved ||= Math.hypot(x, y) > SLIP;
    if (press.moved) Object.assign(pan, { x: press.from.x + x, y: press.from.y + y });
  });
  on(Mouse.UP, ({ localX, localY }) => {
    const tile = press && !press.moved && house?.tileAt(localX, localY);
    press = null;
    if (tile) lookAt(tile);
  });
  on(Mouse.UP_OUTSIDE, () => (press = null));
  on(Mouse.WHEEL, (event) => {
    const at = ZOOMS.findIndex(([zoom]) => zoom === options.zoom);
    options.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, at + Math.sign(event.delta)))][0];
    event.preventDefault?.();
  });
}

const turn = (step) => {
  options.turn = (options.turn + step + 4) % 4;
  centre();
};

const BAR = 32;
const pages = {
  house: {
    xml: (w, h) =>
      action(0, 0, 100, "left", "Turn left") + action(108, 0, 100, "right", "Turn right") + action(w - 100, 0, 100, "centre", "Centre") + menu(216, 1, 140, "zoom") +
      well(0, BAR, w, h - BAR, "house_well",
        node("display_object_wrapper", { x: 6, y: 6, width: w - 12, height: h - BAR - 12, params: 16, style: 0, name: "house" }) +
        xml.label(6, (h - BAR) / 2 - 9, w - 12, 17, "", "empty", { tint: xml.INK.grey, align: "center" }) +
        node("region", { x: 6, y: 6, width: w - 12, height: h - BAR - 12, params: 17, style: 0, name: "touch", treshold: 0 })),
    setUp(view) {
      view.menu("zoom", ZOOMS, options.ref("zoom"));
      view.onClick("left", () => turn(-1));
      view.onClick("right", () => turn(1));
      view.onClick("centre", () => {
        options.zoom = 1;
        centre();
      });
      listen(view);
    },
    draw: () => {},
  },
};

const view = new View({
  id: "dollhouse",
  title: "Dollhouse",
  pages,
  head: () => ["Dollhouse", roomId() ? roomName() : "No room"],
  watch: [ext.game, options, { watch: onVisit }],
  command: ":dollhouse",
  onOpen: open,
});
ext.parts.view = view;
