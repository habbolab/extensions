const ext = oc.extension();

// How fast a followed avatar is caught up with, in ms, and how far below the middle its feet are.
const CATCH_UP = 400;
const FEET = 40;

const ease = (from, to, passed) => from + (to - from) * (1 - Math.exp(-passed / CATCH_UP));
// From 0 to 1, slow at both ends.
const glide = (share) => (1 - Math.cos(Math.PI * Math.min(1, share))) / 2;

// Where the room view goes over a pan: `box` is the room on a screen with the view at 0, 0.
// From its left edge to its right edge, and from top to bottom when it is higher than the screen.
function panRoute(box, width, height) {
  const middle = Math.round((height - box.top - box.bottom) / 2);
  const [top, bottom] = box.bottom - box.top > height ? [-box.top, height - box.bottom] : [middle, middle];
  return { from: { x: -box.left, y: top }, to: { x: width - box.right, y: bottom } };
}

// Takes the camera from the client. step() moves the view, release() gives it all back.
function takeCamera({ mode, user, seconds }) {
  const { engine, room } = ext.game;
  const canvas = engine.getActiveRoomActiveCanvas();
  const home = { x: canvas.screenOffsetX, y: canvas.screenOffsetY, scale: canvas.scale };
  const release = ext.wrap("RoomEngine", "updateRoomCamera", () => {});
  const at = { ...home };
  const moveTo = (x, y) => {
    Object.assign(at, { x, y });
    canvas.screenOffsetX = Math.round(x);
    canvas.screenOffsetY = Math.round(y);
  };
  let route = null;
  if (mode === "pan") {
    const box = engine.getActiveRoomBoundingRectangle(canvas.getId());
    route = panRoute({ left: box.left - home.x, right: box.right - home.x, top: box.top - home.y, bottom: box.bottom - home.y }, canvas._canvasWidth, canvas._canvasHeight);
    moveTo(route.from.x, route.from.y);
  }
  return {
    step(time, passed) {
      if (route) {
        const share = glide(time / (seconds * 1000));
        moveTo(route.from.x + (route.to.x - route.from.x) * share, route.from.y + (route.to.y - route.from.y) * share);
      }
      if (mode !== "follow") return;
      const point = engine.getRoomObjectScreenLocation(room.id, user, oc.class("RoomObjectCategoryEnum").OBJECT_CATEGORY_USER, canvas.getId());
      if (!point) return;
      moveTo(ease(at.x, at.x + canvas._canvasWidth / 2 - point.x, passed), ease(at.y, at.y + canvas._canvasHeight / 2 + FEET - point.y, passed));
    },
    release() {
      release();
      // A room that was left took its view with it.
      if (engine.getRoomCanvas(room.id, canvas.getId()) !== canvas) return;
      // You may have zoomed meanwhile: what was in the middle of the screen then is there again.
      const back = (from, size) => size / 2 - (size / 2 - from) * (canvas.scale / home.scale);
      canvas.screenOffsetX = back(home.x, canvas._canvasWidth);
      canvas.screenOffsetY = back(home.y, canvas._canvasHeight);
      engine.syncRoomCameraLocationToCanvasOffset(room.id, canvas);
    },
  };
}

ext.parts = { ...ext.parts, takeCamera, panRoute, glide };
