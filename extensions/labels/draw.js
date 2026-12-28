const ext = oc.extension();
const { kept, lower, labelOf, learn } = ext.parts;

const USER = 100;
const HEIGHT = 16;
const PAD = 5;
const GAP = 3;
const FONT = "bold 11px Ubuntu, sans-serif";

const friends = { list: null, asked: false, names: new Set() };
const pictures = new Map();
const sprites = new Map();
// Who in the room has a label: [{ index, label }]
let shown = [];
let drawing = null;

function pictureOf({ text, colour }) {
  const key = `${colour} ${text}`;
  if (pictures.has(key)) return pictures.get(key);
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d");
  pen.font = FONT;
  canvas.width = Math.ceil(pen.measureText(text).width) + 2 * PAD;
  canvas.height = HEIGHT;
  pen.fillStyle = "#000";
  pen.fillRect(0, 0, canvas.width, HEIGHT);
  pen.fillStyle = `#${colour}`;
  pen.fillRect(1, 1, canvas.width - 2, HEIGHT - 2);
  Object.assign(pen, { font: FONT, fillStyle: "#fff", textBaseline: "middle" });
  pen.fillText(text, PAD, HEIGHT / 2 + 1);
  const picture = oc.class("BitmapData").fromRgbaBytes(canvas.width, HEIGHT, pen.getImageData(0, 0, canvas.width, HEIGHT).data);
  pictures.set(key, picture);
  return picture;
}

const drop = (index) => {
  const { sprite } = sprites.get(index);
  sprite.parent?.removeChild(sprite);
  sprites.delete(index);
};
// Right after the room is drawn, so a label moves with its user, the scrolling and the zoom.
function place(canvas) {
  const { engine } = ext.game;
  const room = engine.activeRoomId;
  const canvasId = engine._activeRoomActiveCanvas;
  for (const { index, label } of shown) {
    const box = engine.getRoomObjectBoundingRectangle(room, index, USER, canvasId);
    const feet = engine.getRoomObjectScreenLocation(room, index, USER, canvasId);
    let entry = sprites.get(index);
    if (entry && entry.picture !== pictureOf(label)) entry = drop(index);
    if (!box?.height || !feet) {
      if (entry) entry.sprite.visible = false;
      continue;
    }
    if (!entry) {
      const picture = pictureOf(label);
      // Never in the way of the mouse.
      const sprite = Object.assign(new (oc.class("Bitmap"))(picture), { mouseEnabled: false });
      sprites.set(index, (entry = { picture, sprite }));
    }
    const { sprite, picture } = entry;
    if (sprite.parent !== canvas.displayObject) canvas.displayObject.addChild(sprite);
    Object.assign(sprite, { visible: true, x: Math.round(feet.x - picture.width / 2), y: Math.round(box.y - HEIGHT - GAP) });
  }
}

function askFriends() {
  const context = ext.ui.windowManager?.context;
  const List = oc.class("IIDHabboFriendList");
  if (friends.asked || !context || !List) return;
  friends.asked = true;
  context.queueInterface(new List(), ext.guard((_, list) => (friends.list = list), "reading the friend list"));
}
function refresh() {
  askFriends();
  friends.names = new Set((friends.list?.getFriendNames() ?? []).map(lower));
  const users = (ext.game.room?.users ?? []).filter(({ kind }) => kind === "user");
  learn(users);
  shown = users.map((user) => ({ index: user.index, label: labelOf(user, friends.names) })).filter(({ label }) => label);
  for (const index of [...sprites.keys()]) if (!shown.some((each) => each.index === index)) drop(index);
  if (shown.length)
    drawing ??= ext.wrap("RoomSpriteCanvas", "render", function (next, ...args) {
      next(...args);
      if (this === ext.game.engine.getActiveRoomActiveCanvas()) place(this);
    });
  else {
    drawing?.();
    drawing = null;
  }
}

ext.game.watch(refresh);
ext.own(kept.watch(refresh));
// The friend list changes without the room changing.
ext.setInterval(refresh, 3000);
ext.own(() => {
  for (const index of [...sprites.keys()]) drop(index);
});

ext.parts = { ...ext.parts, friends, refresh, sprites };
