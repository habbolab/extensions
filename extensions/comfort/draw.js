const ext = oc.extension();
const { options, USER, FLOOR, WALL, engine, dataOf, isMe, isHidden, always } = ext.parts;

const GHOST = "comfort_ghost";
const furni = ext.list("furni", { persist: true });
const keyOf = ({ id, wall }) => `${wall ? "wall" : "floor"} ${id}`;
let gone = new Set();

// What is hidden is only looked up once for each object, as this runs for all of them in every frame.
let known = new WeakMap();
const inRoom = (object, category) => {
  const { activeRoomId } = engine();
  return engine().getRoomObject(activeRoomId, object.getId(), category) === object;
};
const look = (object) => {
  const category = engine().getRoomObjectCategory(object.getType());
  if (category === FLOOR || category === WALL) return gone.has(keyOf({ id: object.getId(), wall: category === WALL })) && inRoom(object, category) ? "hidden" : "";
  if (category !== USER || !inRoom(object, category)) return "";
  const data = dataOf(object.getId());
  if (!data) return null;
  return isHidden(data) ? "hidden" : isMe(data) ? "me" : "";
};
const seen = (object) => {
  let found = known.get(object);
  if (found === undefined) {
    found = look(object);
    if (found !== null) known.set(object, found);
  }
  return found;
};

// You, once more: see-through and in front of everything, so it only shows where something covers you.
const ghosts = new WeakMap();
const ghostOf = (object) => {
  const visualization = object.getVisualization();
  const body = visualization?.getSprite(0);
  if (!body) return null;
  if (ghosts.get(object)?.body === body) return ghosts.get(object).ghost;
  const sprite = Object.create(body, {
    instanceId: { value: -1 },
    alpha: { get: () => body.alpha * 0.4 },
    relativeDepth: { get: () => body.relativeDepth - 1000 },
    skipMouseHandling: { value: true },
    libraryAssetName: { get: () => "", set: () => {} },
  });
  const shown = {
    instanceId: -1,
    get updateId() {
      return visualization.updateId;
    },
    spriteCount: 1,
    getSprite: () => sprite,
    update: () => {},
  };
  const ghost = Object.create(object, { getVisualization: { value: () => shown } });
  ghosts.set(object, { body, ghost });
  return ghost;
};

const clear = (canvas, id) => canvas._roomObjectCache?.removeObjectCache(id);
const draw = function (next, object, id, time, force, count) {
  const found = seen(object);
  if (found === "hidden") {
    clear(this, id);
    return 0;
  }
  const drawn = next(object, id, time, force, count);
  if (found !== "me") return drawn;
  const ghost = options.behind && drawn ? ghostOf(object) : null;
  if (ghost) return drawn + next(ghost, GHOST, time, force, count + drawn);
  clear(this, GHOST);
  return drawn;
};

let stop = null;
const follow = () => {
  gone = new Set(furni.map(keyOf));
  known = new WeakMap();
  const needed = gone.size || always.length || options.users || options.pets || options.bots || options.behind;
  if (needed) stop ??= ext.wrap("RoomSpriteCanvas", "renderObject", draw);
  else {
    stop?.();
    stop = null;
  }
};
for (const each of [options, always, furni]) each.watch(follow);
follow();
// A photo for the hotel shows everything that is in the room.
ext.parts.forPhoto(() => {
  if (!stop) return;
  stop();
  stop = null;
  return follow;
});

const names = new Map();
ext.packets.intercept("in", "GetGuestRoomResult", ({ values: { data } }) => {
  if (data?.flatId) names.set(data.flatId, data.roomName);
});
const hideFurni = (id, wall) => {
  const room = ext.game.room;
  if (!room || gone.has(keyOf({ id, wall }))) return;
  furni.push({ id, wall, name: room.item(id)?.name || "Furni", room: room.id, where: names.get(room.id) || `Room ${room.id}` });
};
const showFurni = (what) => furni.remove(what);

Object.assign(ext.parts, { furni, hideFurni, showFurni });
