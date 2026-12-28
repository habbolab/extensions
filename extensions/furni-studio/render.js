const ext = oc.extension();
const { newCanvas } = ext.parts;

// One step of the client's animations, in ms.
const TICK = 41;
// Watched this long to find where an animation starts over.
const WATCH = 480;
const SETTLE = 160;
// What never starts over is cut here.
const MOST = 120;
const HOLD = 24;
const WAIT = 15_000;

const vector = (x, y = 0, z = 0) => new (oc.class("Vector3d"))(x, y, z);

// Waits until the client has the drawings of a furni.
function fetched(item) {
  const { engine } = ext.game;
  return new Promise((done, failed) => {
    const late = ext.setTimeout(() => failed(new Error("The furni did not come")), WAIT);
    const ready = () => (late(), done());
    const listener = { disposed: false, imageReady: () => ext.setTimeout(ready, 0), imageFailed: () => (late(), failed(new Error("The furni did not come"))) };
    const result = item.wall ? engine.getWallItemImage(item.typeId, vector(90), 64, listener, 0, null) : engine.getFurnitureImage(item.typeId, vector(90), 64, listener);
    if (result?.id === 0) ready();
  });
}

// The furni as an object of its own, outside any room, the way the client draws its pictures.
function made(item) {
  const { engine } = ext.game;
  const content = engine._roomContentLoader;
  const RoomEngine = oc.class("RoomEngine");
  const Variable = oc.class("RoomObjectVariableEnum");
  const room = engine._roomManager.getRoom(RoomEngine.ROOM_TEMP_ID) ?? engine._roomManager.createRoom(RoomEngine.ROOM_TEMP_ID, null);
  const type = item.wall ? content.getWallItemType(item.typeId, null) : content.getActiveObjectType(item.typeId);
  const colour = item.wall ? content.getWallItemColorIndex(item.typeId) : content.getActiveObjectColorIndex(item.typeId);
  const bank = engine._imageObjectIdBank;
  const reserved = bank.reserveNumber();
  const id = reserved + 1;
  const category = engine.getRoomObjectCategory(type);
  const object = room.createRoomObject(id, type, category);
  const visualization = object?.getVisualization();
  const dispose = () => {
    if (object) room.disposeObject(id, category);
    bank.freeNumber(reserved);
  };
  if (!visualization) {
    dispose();
    throw new Error("This furni cannot be drawn");
  }
  object.getModelController().setNumber(Variable.FURNITURE_COLOR, Number(colour) || 0);
  object.getModelController().setString(Variable.FURNITURE_EXTRAS, "");
  return { object, visualization, dispose, directions: object.getModel().getNumberArray(Variable.FURNITURE_ALLOWED_DIRECTIONS) };
}

// The directions and states a furni has.
async function optionsOf(item) {
  await fetched(item);
  const { visualization, directions, dispose } = made(item);
  try {
    const data = visualization._animatedVisualizationData?.getSizeData(64);
    const states = Array.from({ length: data?.getAnimationCount?.() ?? 0 }, (_, at) => data.getAnimationId(at));
    return { directions: directions?.length ? [...directions] : [90], states: states.length ? [...new Set([0, ...states])].sort((a, b) => a - b) : [0] };
  } finally {
    dispose();
  }
}

// [start, length] of what repeats in a row of pictures. What plays once and stays is shown from the start.
function loopOf(marks, settle = SETTLE, most = MOST, hold = HOLD) {
  for (let period = 1; period <= (marks.length - settle) / 2; period++) {
    let at = settle;
    while (at + period < marks.length && marks[at] === marks[at + period]) at++;
    if (at + period < marks.length) continue;
    if (period === 1) {
      let last = marks.length - 1;
      while (last > 0 && marks[last] === marks[last - 1]) last--;
      return [0, last ? Math.min(marks.length, last + hold) : 1];
    }
    let start = settle;
    while (start > 0 && marks[start - 1] === marks[start - 1 + period]) start--;
    return [start, period];
  }
  return [0, Math.min(most, marks.length)];
}

// What is drawn now, and where it is from the middle of the tile.
function picture(visualization) {
  const bitmap = visualization.getImage(0, -1);
  if (!bitmap) return null;
  const { left, top } = visualization.boundingRectangle;
  const canvas = newCanvas(bitmap.width, bitmap.height);
  const source = bitmap.getSyncedSurfaceCanvas?.();
  if (source) canvas.getContext("2d").drawImage(source, 0, 0);
  bitmap.dispose?.();
  return { canvas, x: left, y: top };
}
const markOf = (visualization) => {
  let mark = "";
  for (let at = 0; at < visualization.spriteCount; at++) {
    const sprite = visualization.getSprite(at);
    if (sprite?.visible) mark += `${at}:${sprite.assetName} ${sprite.offsetX} ${sprite.offsetY} ${sprite.flipH} ${sprite.alpha} ${sprite.color};`;
  }
  return mark;
};

// One direction and state as the client animates it: { frames: [{ canvas, x, y, ticks }], ticks }.
async function animationOf(item, direction, state) {
  await fetched(item);
  const { object, visualization, dispose } = made(item);
  try {
    const geometry = new (oc.class("RoomGeometry"))(64, vector(-135, 30), vector(11, 11, 5));
    object.setDirection(vector(direction));
    object.setState(state, 0);
    object.getEventHandler().processUpdateMessage(new (oc.class("RoomObjectDataUpdateMessage"))(state, new (oc.class("LegacyStuffData"))()));
    const marks = [];
    const pictures = new Map();
    for (let tick = 0; tick < WATCH; tick++) {
      visualization.update(geometry, 1000 + tick * TICK, true, false);
      const mark = markOf(visualization);
      marks.push(mark);
      if (!pictures.has(mark)) pictures.set(mark, picture(visualization));
    }
    geometry.dispose();
    const [start, length] = loopOf(marks);
    const frames = [];
    for (const mark of marks.slice(start, start + length)) {
      const drawn = pictures.get(mark);
      if (!drawn) continue;
      if (frames.at(-1)?.mark === mark) frames.at(-1).ticks++;
      else frames.push({ ...drawn, mark, ticks: 1 });
    }
    return { frames, ticks: frames.reduce((sum, frame) => sum + frame.ticks, 0) };
  } finally {
    dispose();
  }
}

ext.parts = { ...ext.parts, TICK, optionsOf, animationOf, loopOf };
