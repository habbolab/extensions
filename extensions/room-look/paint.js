const ext = oc.extension();
const { REAL, kept, lookOf, here, toNumber, multiply, mix, rainbow, pictureOf, known, roomLook } = ext.parts;

const WHITE = 0xffffff;
const TINTS = { night: 0x5a68c4, warm: 0xffbf80 };
const RAINBOW_EVERY = 80;
const THICKNESS = { room_floor_thickness: "floorThickness", room_wall_thickness: "wallThickness" };
const TYPES = { room_floor_type: "floor", room_wall_type: "wallpaper", room_landscape_type: "landscape" };
const WALLS = ["room_wall_visibility", "room_landscape_visibility"];
const PLANES = ["wallpaper", "floor", "landscape", "walls", "wallThickness", "floorThickness"];

const REAL_PLANES = PLANES.map((key) => REAL[key]).join("|");

let look = REAL;
let desktop = null;
let shown = "";
let planes = "";
let drawnAt = 0;
let picture = null;

const backOf = (now, of = look) => (of.back === "room" ? null : of.back === "rainbow" ? rainbow(of.backColour, of.speed, now) : toNumber(of.backColour));
const tintOf = (now, of = look) => {
  if (of.tint === "room") return WHITE;
  const colour = of.tint === "rainbow" ? rainbow(of.tintColour, of.speed, now) : (TINTS[of.tint] ?? toNumber(of.tintColour));
  return mix(WHITE, colour, of.strength / 100);
};

// What stops last was started first: the wraps below are gone by then, and the client draws what the room wants.
// A room that never got a thickness does not say so, that is 1.
ext.own(() => {
  dropPicture();
  if (desktop?.layoutManager) desktop.redrawColorizers();
  const view = roomLook();
  const model = view?.object?.getModel();
  if (!model) return;
  view.updatePlaneThicknesses({ getUpdateID: () => -2, getNumber: (name) => model.getNumber(name) || 1 });
  readAgain();
});

// The client asks these for the colour behind the room and the one over it, so what the room wants stays as it is.
ext.wrap("RoomDesktop", "fillColorizer", (next, wrapper, colour) =>
  next(wrapper, wrapper.name === "colorizer_wrapper" ? multiply(colour, tintOf(performance.now())) : colour));
ext.wrap("RoomDesktop", "fillBackgroundColorizer", function (next, wrapper) {
  const back = backOf(performance.now());
  if (back === null && !picture?.behind) return next(wrapper);
  if (!wrapper.visible) wrapper.visible = true;
  this.fillColorizer(wrapper, back ?? this.roomBackgroundFill);
});

// The room object with this look on top of what the hotel said.
const dressed = (model) =>
  new Proxy(model, {
    get(target, key) {
      if (key === "getString") return (name) => (TYPES[name] && look[TYPES[name]]) || target.getString(name);
      if (key === "getNumber")
        return (name) => {
          if (THICKNESS[name]) return look[THICKNESS[name]] || target.getNumber(name) || 1;
          if (WALLS.includes(name) && look.walls !== "room") return Number(look.walls === "shown");
          return target.getNumber(name);
        };
      const value = target[key];
      return typeof value == "function" ? value.bind(target) : value;
    },
  });
for (const method of ["updatePlaneThicknesses", "updatePlaneTexturesAndVisibilities"])
  ext.wrap("RoomVisualization", method, function (next, model) {
    return next(this === roomLook() ? dressed(model) : model);
  });
function readAgain() {
  const view = roomLook();
  if (view) Object.assign(view, { _modelUpdateId: -1, _lastUpdateTime: -1000 });
}

function dropPicture() {
  picture?.sprite.parent?.removeChild(picture.sprite);
  picture = null;
}
const canvasOf = () => ext.game.engine?.getRoomCanvas(here(), desktop.getFirstCanvasId());
function placePicture() {
  const found = pictureOf(look.picture);
  const canvas = canvasOf();
  const behind = look.layer === "behind";
  const layer = behind ? desktop.layoutManager?.getRoomView()?.getChildByName("background_wrapper")?.getDisplayObject() : canvas?.displayObject;
  if (!found || !canvas || !layer) return dropPicture();
  if (picture?.bitmap !== found.bitmap) {
    dropPicture();
    const sprite = Object.assign(new (oc.class("Bitmap"))(found.bitmap), { mouseEnabled: false, smoothing: true });
    picture = { bitmap: found.bitmap, sprite };
  }
  picture.behind = behind;
  const { sprite } = picture;
  if (sprite.parent !== layer) layer.addChild(sprite);
  const { bitmap } = found;
  const [middle, centre] = [canvas._canvasWidth / 2, canvas._canvasHeight / 2];
  const zoom = canvas.displayScale;
  let share = look.size / 100;
  let [x, y] = [middle + look.x, centre + look.y];
  if (look.fit === "fill") {
    share = Math.max((middle * 2) / bitmap.width, (centre * 2) / bitmap.height);
    [x, y] = [middle, centre];
  } else if (look.moves) {
    share *= zoom;
    [x, y] = [canvas.screenOffsetX + x * zoom, canvas.screenOffsetY + y * zoom];
  }
  Object.assign(sprite, { scaleX: share, scaleY: share, x: x - (bitmap.width * share) / 2, y: y - (bitmap.height * share) / 2, alpha: 1 - look.see / 100 });
}
// Where a picture has to be to stand in the middle of the screen.
function middleOfScreen({ moves }) {
  const canvas = desktop && canvasOf();
  if (!canvas || !moves) return { x: 0, y: 0 };
  const at = (size, offset) => Math.round((size / 2 - offset) / canvas.displayScale - size / 2);
  return { x: at(canvas._canvasWidth, canvas.screenOffsetX), y: at(canvas._canvasHeight, canvas.screenOffsetY) };
}

function follow() {
  look = lookOf();
  const wanted = PLANES.map((key) => look[key]).join("|");
  if (wanted !== planes) readAgain();
  planes = wanted;
  shown = "";
}
ext.own(kept.watch(follow));
ext.own(known.watch(follow));

// The client asks its desktop for new colours every frame.
ext.wrap("RoomDesktop", "updateColor", function (next) {
  next();
  if (this.roomSession?.roomId !== here()) return;
  const now = performance.now();
  if (this !== desktop) {
    desktop = this;
    planes = "";
    dropPicture();
    follow();
  }
  placePicture();
  const moving = (look.back === "rainbow" || look.tint === "rainbow") && now - drawnAt > RAINBOW_EVERY;
  const wanted = `${here()} ${Boolean(picture?.behind)}`;
  if (wanted === shown && !moving) return;
  [shown, drawnAt] = [wanted, now];
  desktop.redrawColorizers();
});

// A photo for the hotel shows the room as it is.
ext.wrap("RoomEngine", "getRenderRoomMessage", function (next, ...args) {
  const canvas = args[5] > -1 ? this.getRoomCanvas(this.activeRoomId, args[5]) : this.getActiveRoomActiveCanvas();
  if (!canvas || planes === REAL_PLANES) return next(...args);
  const mine = look;
  try {
    look = REAL;
    readAgain();
    canvas.render(-1, true);
    return next(...args);
  } finally {
    look = mine;
    readAgain();
    canvas.render(-1, true);
  }
});

ext.parts = { ...ext.parts, TINTS, backOf, tintOf, middleOfScreen };
