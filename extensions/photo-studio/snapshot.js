const ext = oc.extension();
const { roomColours, paint, newCanvas } = ext.parts;

const MARGIN = 16;

// Takes walls and windows out of the room until the returned function is called.
function hideWalls(room) {
  const { TYPE_FLOOR, TYPE_WALL, TYPE_LANDSCAPE } = oc.class("RoomPlane");
  const before = [TYPE_FLOOR, TYPE_WALL, TYPE_LANDSCAPE].map((type) => room._planeTypeVisibilities[type]);
  const standing = new Set(room._planes.filter((plane) => plane.type !== TYPE_FLOOR).map((plane) => plane.uniqueId));
  const hidden = Array.from({ length: room.spriteCount }, (_, at) => room.getSprite(at)).filter((sprite) => sprite.visible && standing.has(sprite.planeId));
  room.updatePlaneTypeVisibilities(before[0], false, false);
  for (const sprite of hidden) sprite.visible = false;
  return () => {
    room.updatePlaneTypeVisibilities(...before);
    for (const sprite of hidden) sprite.visible = true;
  };
}

// What the client's snapshot does with each thing in the room.
function choose({ avatars, walls }) {
  const { engine, room } = ext.game;
  const { OBJECT_CATEGORY_CURSOR: cursor, OBJECT_CATEGORY_USER: user, OBJECT_CATEGORY_WALLITEM: wallItem } = oc.class("RoomObjectCategoryEnum");
  return (object) => {
    const is = (category) => engine.getRoomObject(room.id, object.getId(), category) === object;
    const drawn = object.getVisualization();
    if (object.getType() === "selection_arrow" || is(cursor) || (!walls && is(wallItem))) return { visibility: "hidden" };
    // An avatar left out still counts for the size, so the picture stays where it is.
    return {
      visibility: !avatars && is(user) ? "bounds" : "visible",
      typingSpriteInstanceId: drawn?.typingBubbleSprite?.instanceId,
      screenshotExcludedFilters: drawn?.filters,
    };
  };
}

// The whole room as a canvas, at one pixel for each pixel of the room, or two.
function takePhoto(options) {
  const { engine, room } = ext.game;
  const canvas = room && engine.getActiveRoomActiveCanvas();
  if (!canvas) throw new Error("Go into a room first");
  const colours = roomColours();
  const back = options.background ? colours.back : null;
  const show = options.walls ? null : hideWalls(engine.getObjectRoom(room.id).getVisualization());
  let bitmap;
  try {
    // The client draws the room whole at its own size, and puts the view back where it was.
    bitmap = canvas.createSnapshotBitmap(back === null ? 0 : (0xff000000 | back) >>> 0, false, choose(options));
  } finally {
    show?.();
    canvas.render(-1, true);
  }
  const { width, height } = bitmap;
  const plain = newCanvas(width + 2 * MARGIN, height + 2 * MARGIN);
  paint(plain, bitmap.getSyncedSurfaceCanvas(), { back, over: colours.over }, MARGIN, MARGIN, width, height);
  bitmap.dispose();
  if (options.scale === 1) return plain;
  const large = newCanvas(plain.width * options.scale, plain.height * options.scale);
  const pen = large.getContext("2d");
  pen.imageSmoothingEnabled = false;
  pen.drawImage(plain, 0, 0, large.width, large.height);
  return large;
}

ext.parts = { ...ext.parts, hideWalls, takePhoto };
