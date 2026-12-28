const ext = oc.extension();
const { story, data, roomId, INK } = ext.parts;
const { label, background, node } = ext.ui.xml;

// The characters are avatars only this screen has, in a category of their own, so nothing that lists or counts users
// finds them. Each has a tag above it that says it is part of a story.
const CATEGORY = 1011;
const shown = new Map();
const options = ext.state({ on: true }, { persist: true });
const engine = () => ext.game.engine;
const vector = (...args) => new (oc.class("Vector3d"))(...args);
const send = (object, message, ...args) => object.getEventHandler()?.processUpdateMessage(new (oc.class(message))(...args));

// Where an avatar stands on a tile, or nothing when there is no floor.
function standing(room, x, y) {
  const heights = engine().getFurniStackingHeightMap(room);
  if (!heights?.validateLocation(x, y, 1, 1, 0, 0, 0, 0, true)) return null;
  return engine().fixedUserLocation(room, vector(x, y, heights.getTileHeight(x, y)));
}

const TAG = 44;
function tag(name) {
  const pen = document.createElement("canvas").getContext("2d");
  pen.font = "bold 12px Ubuntu, sans-serif";
  const width = Math.max(64, Math.ceil(pen.measureText(name).width) + 20);
  // The outermost element has no parent to draw on, so it draws itself.
  const words = label(0, 2, width, 17, name, "", { tint: "ffffff", style: "u_bold", align: "center" }) + label(0, 17, width, 17, "Story", "", { tint: INK.amber, align: "center" });
  const view = ext.ui.build(node("background", { x: 0, y: 0, width, height: TAG - 8, params: 0, style: 3, name: "story_tag", color: "0xcc1c1c1c", background: "true" }, words));
  // Under every window of the layer above the room, which a click in the room does not put behind it.
  ext.ui.windowManager.getDesktop(1).addChildAt(view, 0);
  return view;
}

function spawn(room, character, at) {
  // The room only moves what is in the categories it knows: without this they never blink or stop talking.
  engine().addObjectUpdateCategory(CATEGORY);
  const object = engine().createObject(engine().getRoomIdentifier(room), character.id, "user", CATEGORY);
  if (!object) return null;
  const angle = vector(character.dir * 45);
  send(object, "RoomObjectAvatarUpdateMessage", at, null, angle, character.dir * 45, false, 0);
  send(object, "RoomObjectAvatarFigureUpdateMessage", character.figure, character.gender);
  return object;
}
function remove(id) {
  const npc = shown.get(id);
  if (!npc) return;
  shown.delete(id);
  if (engine()?.getRoomObject(npc.room, id, CATEGORY) === npc.object) engine().disposeObject(npc.room, id, CATEGORY);
  npc.tag.dispose();
}
const removeAll = () => [...shown.keys()].forEach(remove);

// Nothing is put in a room that is being left.
let leaving = 0;
const left = () => {
  removeAll();
  leaving = Date.now() + 8000;
};
ext.packets.intercept("out", "OpenFlatConnection", left);
ext.packets.intercept("in", ["RoomReady", "CloseConnection"], () => {
  removeAll();
  leaving = 0;
});

// Makes the room show what the story says. Also run on a timer: the floor and the furni arrive after the room.
function sync() {
  const room = ext.game.room?.id;
  const wanted = options.on && room && Date.now() > leaving ? (story()?.characters ?? []) : [];
  for (const [id] of shown) if (!wanted.some((each) => each.id === id)) remove(id);
  for (const character of wanted) {
    const at = standing(room, character.x, character.y);
    const key = at && JSON.stringify([room, character.name, character.figure, character.gender, character.dir, at.x, at.y, at.z]);
    const npc = shown.get(character.id);
    if (npc && npc.key === key && engine().getRoomObject(room, character.id, CATEGORY) === npc.object) continue;
    remove(character.id);
    const object = at && spawn(room, character, at);
    if (object) shown.set(character.id, { room, key, object, tag: tag(character.name) });
  }
}
ext.setInterval(sync, 400);
ext.own(data.watch(sync));
ext.own(options.watch(sync));
ext.own(removeAll);
ext.own(() => engine()?.removeObjectUpdateCategory(CATEGORY));

// The tags follow the avatars when the room is moved or zoomed.
ext.wrap("RoomSpriteCanvas", "render", function (next, ...args) {
  next(...args);
  if (!shown.size || this !== engine()?.getActiveRoomActiveCanvas()) return;
  for (const [id, npc] of shown) {
    const at = engine().getRoomObjectScreenLocation(npc.room, id, CATEGORY);
    if (!at) continue;
    const x = Math.round(at.x - npc.tag.width / 2);
    const y = Math.round(at.y - 92 * this.scale - TAG);
    if (npc.tag.x !== x || npc.tag.y !== y) Object.assign(npc.tag, { x, y });
  }
});

// A photo for the hotel is of the room without them.
ext.wrap("RoomEngine", "getRenderRoomMessage", function (next, ...args) {
  const canvas = args[5] > -1 ? this.getRoomCanvas(this.activeRoomId, args[5]) : this.getActiveRoomActiveCanvas();
  if (!canvas || !shown.size) return next(...args);
  try {
    removeAll();
    canvas.render(-1, true);
    return next(...args);
  } finally {
    sync();
    canvas.render(-1, true);
  }
});

const idOf = (object) => [...shown].find(([, npc]) => npc.object === object)?.[0];
const talking = (id, words) => {
  const npc = shown.get(id);
  if (npc) send(npc.object, "RoomObjectAvatarChatUpdateMessage", Math.min(5, words.split(/\s+/).length));
};

ext.parts = { ...ext.parts, options, npcs: { idOf, talking, standing } };
