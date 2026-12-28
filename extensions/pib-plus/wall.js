const ext = oc.extension();
const { roomId } = ext.parts;

const WALL = 20;
const LEFT = 90;
const RIGHT = 180;
const PLACE = /^:w=(-?\d+),(-?\d+) l=(-?\d+),(-?\d+) ([lr])$/;

const read = (text) => {
  const found = PLACE.exec(String(text ?? "").trim());
  if (!found) return null;
  const [x, y, left, down] = found.slice(1, 5).map(Number);
  return { x, y, left, down, side: found[5] };
};
const write = ({ x, y, left, down, side }) => `:w=${x},${y} l=${left},${down} ${side}`;

const geometry = () => ext.game.engine?.getLegacyGeometry(roomId());
// How many steps the hotel counts for a tile, which is not the same in every room. In most a step is a pixel.
const perTile = () => (geometry()?.scale || 64) / 2;
const heightAt = (x, y) => geometry()?.getTileHeight(x, y) ?? 0;

// Where the client puts it in the room, and back. The client itself cuts the steps off, which can lose one.
const pointOf = ({ x, y, left, down, side }) => {
  const size = perTile();
  return side === "r"
    ? { x: x + left / size - 0.5, y: y + 0.5, z: heightAt(x, y) - (down - left / 2) / size }
    : { x: x + 0.5, y: y - left / size + 0.5, z: heightAt(x, y) - (down - (size - left) / 2) / size };
};
const placeOf = (point, turned) => {
  const size = perTile();
  const right = turned === RIGHT;
  const along = right ? point.x + 0.5 : 0.5 - point.y;
  const steps = Math.round(along * size);
  const tile = right ? Math.floor(steps / size) : Math.ceil(steps / size) - 1;
  const left = steps - tile * size;
  const [x, y] = right ? [tile, Math.round(point.y - 0.5)] : [Math.round(point.x - 0.5), -tile];
  return { x, y, left, down: Math.round((heightAt(x, y) - point.z) * size + (right ? left : size - left) / 2), side: right ? "r" : "l" };
};

// Where a place is on the screen, in steps.
const spotOf = ({ x, y, left, down, side }) => {
  const size = perTile();
  return [size * (x - y) + left - (side === "r" ? size : 0), (size / 2) * (x + y) + down - size * heightAt(x, y)];
};
// The same spot on the screen, written from another tile.
const from = (place, x, y, left = place.left) => {
  const size = perTile();
  return { ...place, x, y, left, down: Math.round(place.down + (size / 2) * (place.x + place.y - x - y) + size * (heightAt(x, y) - heightAt(place.x, place.y))) };
};
const move = (place, across, down = 0) => {
  const size = perTile();
  const steps = place.left + across;
  const right = place.side === "r";
  const tiles = right ? Math.floor(steps / size) : Math.ceil(steps / size) - 1;
  return from({ ...place, down: place.down + down }, place.x + (right ? tiles : 0), place.y - (right ? 0 : tiles), steps - tiles * size);
};
// What is drawn on top follows from how near it is to you. One tile nearer and one down is the same spot on the screen.
const nearer = (place, tiles) => from(place, place.x + tiles, place.y + tiles);

// Around a corner an item would end up behind the other wall. This keeps it in front, on the same spot of the screen.
const AROUND = 64;
const isFloor = (x, y) => Boolean(ext.game.engine?.getFurniStackingHeightMap(roomId())?.validateLocation(x, y, 1, 1, 0, 0, 0, 0, true));
const inSight = (place) => {
  const [across, down] = place.side === "r" ? [0, 1] : [1, 0];
  for (let tiles = 0; tiles < AROUND; tiles++) if (isFloor(place.x + tiles + across, place.y + tiles + down)) return tiles ? nearer(place, tiles) : place;
  return place;
};

const canvas = () => ext.game.engine?.getRoomCanvas(roomId(), ext.game.engine._activeRoomActiveCanvas);
const view = () => ext.game.engine?.getRoomCanvasGeometry(roomId(), ext.game.engine._activeRoomActiveCanvas);
const vector = ({ x, y, z }) => new (oc.class("Vector3d"))(x, y, z);
const depthOf = (place) => view()?.getScreenPosition(vector(pointOf(place)))?.z ?? 0;
// A place on the floor in the middle of what you see.
const middle = (side = "r") => {
  const size = perTile();
  const [shown, eye] = [canvas(), view()];
  if (!shown || !eye) return null;
  const screen = { x: -shown.screenOffsetX, y: -shown.screenOffsetY };
  const floor = eye.getPlanePosition(screen, vector({ x: 0, y: 0, z: 0 }), vector({ x: 1, y: 0, z: 0 }), vector({ x: 0, y: 1, z: 0 }));
  if (!floor) return null;
  const place = { x: Math.floor(floor.x), y: Math.floor(floor.y), left: size / 2, down: 0, side };
  const at = eye.getScreenPoint(vector(pointOf(place)));
  const step = eye.scale / (2 * size);
  return at ? move(place, Math.round((screen.x - at.x) / step), Math.round((screen.y - at.y) / step)) : null;
};

const objectOf = (id) => ext.game.engine?.getRoomObject(roomId(), id, WALL) ?? null;
const put = (object, place) => {
  object.setLocation(vector(pointOf(place)));
  object.setDirection(vector({ x: place.side === "r" ? RIGHT : LEFT, y: 0, z: 0 }));
};
const nameOf = ({ className, name }, data) => {
  const poster = /^poster$/.test(className) && ext.ui.windowManager?.localization?.getLocalization?.(`poster_${data}_name`);
  return poster || name || className;
};

// What you see before it is sent: only on your own screen.
const draft = new Map();
const watchers = new Set();
const changed = () => watchers.forEach((run) => run());
const items = () =>
  (ext.game.room?.wallItems ?? []).filter(({ id }) => id > 0).map((item) => {
    const object = objectOf(item.id);
    const data = object?.getModel()?.getString("furniture_data") ?? "";
    const [point, turned] = [object?.getLocation(), object?.getDirection()?.x];
    const now = point ? placeOf(point, turned) : null;
    const planned = draft.get(item.id);
    return { id: item.id, type: item.typeId, className: item.className, owner: item.owner, ownerId: item.ownerId, name: nameOf(item, data), data, place: planned?.from ?? now, shown: now };
  });
const plan = (id, place) => {
  const object = objectOf(id);
  if (!object) return;
  const start = draft.get(id)?.from ?? placeOf(object.getLocation(), object.getDirection().x);
  if (write(start) === write(place)) draft.delete(id);
  else draft.set(id, { from: start, to: place });
  put(object, place);
};
// An item that was moved by the hotel meanwhile stays where the hotel has it.
const putBack = (ids = [...draft.keys()]) => {
  for (const id of ids) {
    const [planned, object] = [draft.get(id), objectOf(id)];
    draft.delete(id);
    if (planned && object && write(placeOf(object.getLocation(), object.getDirection().x)) === write(planned.to)) put(object, planned.from);
  }
  changed();
};
ext.own(() => putBack());
ext.parts.forPhoto(() => {
  const moved = [...draft]
    .map(([id, planned]) => ({ ...planned, object: objectOf(id) }))
    .filter(({ object, to }) => object && write(placeOf(object.getLocation(), object.getDirection().x)) === write(to));
  if (!moved.length) return;
  moved.forEach(({ object, from }) => put(object, from));
  return () => moved.forEach(({ object, to }) => put(object, to));
});

const NONE = { left: 0, top: 0, width: 0, height: 0 };
// The picture of an item around its place, in steps.
const boxOf = (id) => {
  const seen = objectOf(id)?.getVisualization();
  const box = seen?.boundingRectangle ?? NONE;
  const step = (32 / perTile()) * (seen?._spriteRenderScale || 1) * ((view()?.scale ?? 64) / 64);
  return Object.fromEntries(Object.keys(NONE).map((key) => [key, Math.round((box[key] || 0) / step)]));
};

ext.parts = { ...ext.parts, WALL, readPlace: read, writePlace: write, pointOf, placeOf, spotOf, move, nearer, inSight, depthOf, middle, vector, items, draft, plan, putBack, boxOf, onWall: (run) => watchers.add(run), wallChanged: changed };
