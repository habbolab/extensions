const ext = oc.extension();
const { REAL, paperOfRoom, toneOf, backOf, tintOf, toHex, multiply, pictureOf } = ext.parts;

const [W, H] = [130, 106];
const FLOOR = [[65, 34], [115, 59], [65, 84], [15, 59]];
const LEFT = [[15, 59], [15, 37], [65, 12], [65, 34]];
const RIGHT = [[65, 12], [115, 37], [115, 59], [65, 34]];
const TONES = { wallpaper: 0xb8bccb, floor: 0x9a6a10 };

// A little room with this look, for the card on top of a page.
function drawLook(changes) {
  const look = { ...REAL, ...changes };
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const pen = canvas.getContext("2d");
  const fill = (points, colour) => {
    pen.fillStyle = toHex(colour);
    pen.beginPath();
    points.forEach((point) => pen.lineTo(...point));
    pen.fill();
  };
  const own = pictureOf(look.picture);
  const drawOwn = () => {
    const share = look.fit === "fill" ? Math.max(W / own.width, H / own.height) : Math.min(1, Math.max(0.15, ((look.size / 100) * own.width) / 900)) * (W / own.width);
    pen.globalAlpha = 1 - look.see / 100;
    pen.drawImage(own.image, (W - own.width * share) / 2, (H - own.height * share) / 2, own.width * share, own.height * share);
    pen.globalAlpha = 1;
  };
  const toneNow = (kind) => toneOf(kind, look[kind] || paperOfRoom(kind)) ?? TONES[kind];
  pen.fillStyle = toHex(backOf(0, look) ?? 0);
  pen.fillRect(0, 0, W, H);
  if (own && look.layer === "behind") drawOwn();
  if (look.walls !== "hidden") {
    fill(LEFT, multiply(toneNow("wallpaper"), 0xcccccc));
    fill(RIGHT, toneNow("wallpaper"));
  }
  fill(FLOOR, toneNow("floor"));
  if (own && look.layer === "over") drawOwn();
  pen.globalCompositeOperation = "multiply";
  pen.fillStyle = toHex(tintOf(0, look));
  pen.fillRect(0, 0, W, H);
  return canvas;
}

const drawn = new Map();
function showLook(view, name, look) {
  const element = view.find(name);
  const own = pictureOf(look.picture);
  const key = JSON.stringify([look, Boolean(own), paperOfRoom("wallpaper"), paperOfRoom("floor")]);
  element.visible = true;
  if (drawn.get(name)?.key === key && drawn.get(name).element === element) return;
  const pixels = drawLook(look).getContext("2d").getImageData(0, 0, W, H).data;
  const before = drawn.get(name)?.bitmap;
  const bitmap = oc.class("BitmapData").fromRgbaBytes(W, H, pixels);
  Object.assign(element, { bitmap });
  drawn.set(name, { key, element, bitmap });
  before?.dispose();
}

ext.parts = { ...ext.parts, showLook };
