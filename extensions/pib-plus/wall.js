const ext = oc.extension();
const { roomId } = ext.parts;

const WALL = 20;
// The hotel counts a tile as 16 steps. A step is two pixels on the screen, sideways as well as down.
const TILE = 16;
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
const heightAt = (x, y) => geometry()?.getTileHeight(x, y) ?? 0;

// Where the client puts it in the room, and back. The client itself cuts the steps off, which can lose one.
const pointOf = ({ x, y, left, down, side }) =>
  side === "r"
    ? { x: x + left / TILE - 0.5, y: y + 0.5, z: heightAt(x, y) - (down - left / 2) / TILE }
    : { x: x + 0.5, y: y - left / TILE + 0.5, z: heightAt(x, y) - (down - (TILE - left) / 2) / TILE };
const placeOf = (point, turned) => {
  const right = turned === RIGHT;
  const along = right ? point.x + 0.5 : 0.5 - point.y;
  const steps = Math.round(along * TILE);
  const tile = right ? Math.floor(steps / TILE) : Math.ceil(steps / TILE) - 1;
  const left = steps - tile * TILE;
  const [x, y] = right ? [tile, Math.round(point.y - 0.5)] : [Math.round(point.x - 0.5), -tile];
  return { x, y, left, down: Math.round((heightAt(x, y) - point.z) * TILE + (right ? left : TILE - left) / 2), side: right ? "r" : "l" };
};

// Where a place is on the screen, in steps.
const spotOf = ({ x, y, left, down, side }) => [TILE * (x - y) + left - (side === "r" ? TILE : 0), (TILE / 2) * (x + y) + down - TILE * heightAt(x, y)];
// The same spot on the screen, written from another tile.
const from = (place, x, y, left = place.left) => ({ ...place, x, y, left, down: Math.round(place.down + (TILE / 2) * (place.x + place.y - x - y) + TILE * (heightAt(x, y) - heightAt(place.x, place.y))) });
const move = (place, across, down = 0) => {
  const steps = place.left + across;
  const right = place.side === "r";
  const tiles = right ? Math.floor(steps / TILE) : Math.ceil(steps / TILE) - 1;
  return from({ ...place, down: place.down + down }, place.x + (right ? tiles : 0), place.y - (right ? 0 : tiles), steps - tiles * TILE);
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
  const [shown, eye] = [canvas(), view()];
  if (!shown || !eye) return null;
  const screen = { x: -shown.screenOffsetX, y: -shown.screenOffsetY };
  const floor = eye.getPlanePosition(screen, vector({ x: 0, y: 0, z: 0 }), vector({ x: 1, y: 0, z: 0 }), vector({ x: 0, y: 1, z: 0 }));
  if (!floor) return null;
  const place = { x: Math.floor(floor.x), y: Math.floor(floor.y), left: TILE / 2, down: 0, side };
  const at = eye.getScreenPoint(vector(pointOf(place)));
  const step = eye.scale / (2 * TILE);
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

const NONE = { left: 0, top: 0, width: 0, height: 0 };
// The picture of an item around its place, in steps.
const boxOf = (id) => {
  const seen = objectOf(id)?.getVisualization();
  const box = seen?.boundingRectangle ?? NONE;
  const size = 2 * (seen?._spriteRenderScale || 1) * ((view()?.scale ?? 64) / 64);
  return Object.fromEntries(Object.keys(NONE).map((key) => [key, Math.round((box[key] || 0) / size)]));
};

ext.parts = { ...ext.parts, WALL, readPlace: read, writePlace: write, pointOf, placeOf, spotOf, move, nearer, inSight, depthOf, middle, vector, items, draft, plan, putBack, boxOf, onWall: (run) => watchers.add(run), wallChanged: changed };
