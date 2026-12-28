const ext = oc.extension();
const { replace, newPlan, nameOf, SIDE } = ext.parts;

const variable = (name) => oc.class("RoomObjectVariableEnum")[name];

// Whether the client draws anything of it: what is hidden in the room is left behind.
function isShown(object) {
  const visualization = object?.getVisualization();
  for (let at = 0; at < (visualization?.spriteCount ?? 0); at++) {
    const sprite = visualization.getSprite(at);
    if (sprite?.visible && sprite.alpha !== 0 && (sprite.asset || sprite.nativeTexture)) return true;
  }
  return false;
}
const unknown = (name) => name.startsWith("type_");

// The room you are in as your screen has it: floor, walls, papers and furni.
function planOfRoom() {
  const { engine, room } = ext.game;
  const parser = room && engine.getObjectRoom(room.id)?.getEventHandler()?._planeParser;
  if (!parser) throw new Error("Go into a room first");
  const map = Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (_, x) => {
    const z = parser._tileMatrixOriginal[y]?.[x];
    return z >= 0 && z < 36 ? Math.floor(z).toString(36) : "x";
  }).join(""));
  const instance = engine.getRoom(room.id);
  const [x, y] = ["ROOM_DOOR_X", "ROOM_DOOR_Y"].map((name) => Math.floor(instance.getNumber(variable(name))));
  const model = engine.getObjectRoom(room.id).getModel();
  const look = (name, usual) => model.getString(variable(name)) || usual;
  const items = [];
  for (const item of room.furni) {
    const name = nameOf(item.typeId);
    if (unknown(name) || !isShown(engine.getRoomObject(room.id, item.id, 10))) continue;
    items.push({ name, wall: false, x: item.x, y: item.y, z: Math.round(item.z * 100) / 100, dir: item.dir, state: Number(item.state) || 0 });
  }
  const legacy = engine.getLegacyGeometry(room.id);
  for (const item of room.wallItems) {
    const object = engine.getRoomObject(room.id, item.id, 20);
    const name = nameOf(item.typeId, true);
    if (unknown(name) || !isShown(object)) continue;
    const at = legacy.getOldLocationString(object.getLocation(), object.getDirection().x);
    if (at) items.push({ name, wall: true, at, state: Number(item.state) || 0 });
  }
  const plan = newPlan(1, 1);
  return {
    ...plan,
    map,
    door: x > 0 || y > 0 ? { x, y, dir: 2 } : plan.door,
    wall: look("ROOM_WALL_TYPE", plan.wall),
    floor: look("ROOM_FLOOR_TYPE", plan.floor),
    landscape: look("ROOM_LANDSCAPE_TYPE", plan.landscape),
    items: items.map((item, at) => ({ id: at + 1, ...item })),
  };
}
const copyRoom = () => replace(planOfRoom());

ext.parts = { ...ext.parts, copyRoom };
