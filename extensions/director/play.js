const ext = oc.extension();
const { filmOf, subtitles, shotAt, seconds, onVisit, roomName, fileName } = ext.parts;

// The operations of the client's cinematic camera.
const CINEMA = { start: 76, stop: 70, move: 72, follow: 73, zoom: 74, dark: 79 };
const EASE_IN_OUT = 4;
const USERS = 100;
const DARK = { on: 0, off: 1, percent: 85, radius: 2, circle: 0, ellipse: 1, soft: 1 };
const operation = (actionCode, ...values) => ({ actionCode, getInt: (at) => values[at] | 0, getBoolean: (at) => values[at] === 1 });

// The client keeps its cinematic camera with the view of the room.
let desktop = null;
ext.wrap("RoomDesktop", "update", function (next, ...args) {
  desktop = this;
  return next(...args);
});

const show = ext.state({ running: null, made: null });
const userNamed = (name) => ext.game.room?.users.find((user) => user.name === name);
const vector = (x, y, z) => new (oc.class("Vector3d"))(x, y, z);

// Takes the camera. apply() sets up a shot, release() gives everything back as it was.
function direct(controller, canvas, onSkip) {
  const { engine, room } = ext.game;
  const geometry = canvas.geometry;
  const home = { x: canvas.screenOffsetX, y: canvas.screenOffsetY, scale: canvas.scale, geometry: geometry.scale };
  const send = (...values) => controller.processOperation(operation(...values));
  const centreOf = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(controller), "darknessCenter").get;
  let tile = null;
  // A spotlight on a tile has nothing to follow, so the middle of it is worked out here.
  Object.defineProperty(controller, "darknessCenter", {
    configurable: true,
    get() {
      if (!tile) return centreOf.call(this);
      const point = geometry.getScreenPoint(vector(...tile));
      point.x = (point.x + canvas._canvasWidth / 2) * canvas.scale + canvas.screenOffsetX;
      point.y = (point.y + canvas._canvasHeight / 2) * canvas.scale + canvas.screenOffsetY;
      return point;
    },
  });
  // The client's skip button stops your own show, and nothing about it goes to the hotel.
  Object.defineProperty(controller, "canSkip", { configurable: true, get: () => true });
  controller.skip = onSkip;
  // A cinematic of the room itself goes before yours.
  controller.onCinematicOperations = (event) => {
    onSkip();
    controller.onCinematicOperations(event);
  };
  const release = () => {
    for (const name of ["darknessCenter", "canSkip", "skip", "onCinematicOperations"]) delete controller[name];
    // The view went with its room.
    if (controller._disposed || engine.getRoomCanvas(room.id, canvas.getId()) !== canvas) return;
    send(CINEMA.stop, 0, 1);
    controller._darkness = null;
    geometry.scale = home.geometry;
    engine.setRoomCanvasScale(room.id, canvas.getId(), home.scale, null, null, false, true);
    canvas.screenOffsetX = home.x;
    canvas.screenOffsetY = home.y;
    engine.syncRoomCameraLocationToCanvasOffset(room.id, canvas);
  };
  send(CINEMA.start, 0, 0, 0, Math.round(canvas.scale * 100), 0, 0, 0, 0, 0, 0);
  return {
    release,
    apply(shot) {
      const ms = shot.glide * 1000;
      // Zoom is told apart from how large the room itself is drawn.
      send(CINEMA.zoom, ms, Math.round((shot.zoom * 64) / geometry.scale));
      const followed = userNamed(shot.follow);
      if (followed) send(CINEMA.follow, USERS, followed.index);
      else if (!shot.follow) send(CINEMA.move, ms, EASE_IN_OUT, Math.round(shot.at.x * 1000), Math.round(shot.at.y * 1000), 0, -1, -1);
      const lit = shot.light?.user ? userNamed(shot.light.user) : null;
      tile = shot.light?.tile ?? null;
      if (!lit && !tile) return send(CINEMA.dark, DARK.off);
      send(CINEMA.dark, DARK.on, DARK.percent, DARK.radius, tile ? DARK.ellipse : DARK.circle, DARK.soft, 0, USERS, lit?.index ?? -1);
    },
  };
}

// Plays shots, and films them when asked. `done` runs once everything is back.
function play(shots, { record = false, done = () => {} } = {}) {
  if (show.running) return;
  const { engine, room } = ext.game;
  const canvas = room && engine.getActiveRoomActiveCanvas();
  const controller = desktop?.roomSession?.roomId === room?.id ? desktop?._cinematicController : null;
  if (!canvas || !controller) throw new Error("Go into a room first");
  if (controller._isCinematicActive) throw new Error("The room is playing its own cinematic");
  // A shot without a spotlight would light up what the room keeps dark.
  if (controller._darkness?.opacity) throw new Error("The room is dark");
  if (!shots.length) throw new Error("Add a shot first");
  const length = seconds(shots) * 1000;
  const name = roomName();
  const camera = direct(controller, canvas, () => stop());
  const caption = subtitles();
  let film = null;
  let at = 0;
  const started = performance.now();
  try {
    film = record ? filmOf(canvas, controller) : null;
    camera.apply(shots[0]);
    caption.show(shots[0].text);
  } catch (error) {
    film?.drop();
    caption.remove();
    camera.release();
    throw error;
  }
  const stopTicking = ext.setInterval(() => {
    const time = performance.now() - started;
    if (time >= length || ext.game.room?.id !== room.id) return stop();
    try {
      const next = shotAt(shots, time);
      if (next !== at) camera.apply(shots[(at = next)]);
      caption.show(shots[at].text);
      film?.draw(shots[at].text);
    } catch (error) {
      stop();
      throw error;
    }
  }, 1000 / 30);
  const giveBack = ext.own(() => {
    caption.remove();
    camera.release();
  });
  const closeFilm = film && ext.own(film.drop);
  const escape = ext.listen(window, "keydown", (event) => event.key === "Escape" && stop());
  async function finish() {
    stopTicking();
    escape();
    giveBack();
    const time = Math.min(performance.now() - started, length);
    try {
      if (film) {
        const blob = await film.end();
        const type = blob.type === "video/mp4" ? "mp4" : "webm";
        show.made = { blob, name: fileName(name, type), type, seconds: time / 1000 };
      }
    } finally {
      closeFilm?.();
      show.running = null;
      done();
    }
  }
  let ending = null;
  const stop = () => (ending ??= ext.guard(finish, "playing the shots")());
  show.running = { stop, record };
}
onVisit((named) => !named && show.running?.stop());

ext.parts = { ...ext.parts, show, play };
