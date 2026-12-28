const ext = oc.extension();

// The launcher has no place to save a file to.
const SAVES = !globalThis.openclientLaunch;
const WHITE = 0xffffff;

// The client draws the room's colours from here, every frame.
let desktop = null;
ext.wrap("RoomDesktop", "updateColor", function (next) {
  desktop = this;
  next();
});

const hex = (colour) => `#${(colour & WHITE).toString(16).padStart(6, "0")}`;

// What the client would paint a layer of the room view with, with what other extensions make of it.
function fillOf(name, fill) {
  let colour = 0;
  const graphics = { clear() {}, beginFill: (value) => (colour = value), drawRect() {}, endFill() {} };
  const wrapper = { name, visible: true, width: 1, height: 1, getDisplayObject: () => ({ graphics }) };
  fill(wrapper);
  return wrapper.visible ? colour : 0;
}
// The colour behind the room, and the one the whole view is multiplied with.
function roomColours() {
  if (!desktop || desktop.roomSession?.roomId !== ext.game.room?.id) return { back: 0, over: WHITE };
  return {
    back: fillOf("background_wrapper", (wrapper) => desktop.fillBackgroundColorizer(wrapper)),
    over: fillOf("colorizer_wrapper", (wrapper) => desktop.fillColorizer(wrapper, desktop.roomOverlayColor)),
  };
}

// Draws a picture of the room at a place on a canvas. Without `back` the rest stays see through.
function paint(canvas, room, { back = null, over = WHITE }, x = 0, y = 0, width = room.width, height = room.height) {
  const pen = canvas.getContext("2d");
  pen.globalCompositeOperation = "source-over";
  pen.clearRect(0, 0, canvas.width, canvas.height);
  if (back !== null) {
    pen.fillStyle = hex(back);
    pen.fillRect(0, 0, canvas.width, canvas.height);
  }
  pen.drawImage(room, x, y, width, height);
  if (over === WHITE) return;
  pen.globalCompositeOperation = "multiply";
  pen.fillStyle = hex(over);
  pen.fillRect(0, 0, canvas.width, canvas.height);
  if (back !== null) return;
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(room, x, y, width, height);
}

const newCanvas = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

// Shows a canvas as large as fits in a picture of a window. `version` changes with what is on it.
const shown = new Map();
function showPicture(view, name, source, version) {
  const element = view.find(name);
  if (!element) return;
  element.visible = Boolean(source);
  const before = shown.get(name);
  if (!source || (before?.element === element && before.version === version)) return;
  const { width, height } = element;
  const share = Math.min(1, width / source.width, height / source.height);
  const [w, h] = [Math.round(source.width * share), Math.round(source.height * share)];
  const canvas = newCanvas(width, height);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const [left, top] = [Math.round((width - w) / 2), Math.round((height - h) / 2)];
  // Squares show where a picture is see through.
  for (let y = 0; y < h; y += 8)
    for (let x = 0; x < w; x += 8) {
      pen.fillStyle = (x + y) % 16 ? "#e9e9e1" : "#ffffff";
      pen.fillRect(left + x, top + y, Math.min(8, w - x), Math.min(8, h - y));
    }
  pen.drawImage(source, left, top, w, h);
  const bitmap = oc.class("BitmapData").fromRgbaBytes(width, height, pen.getImageData(0, 0, width, height).data);
  element.bitmap = bitmap;
  shown.set(name, { element, version, bitmap });
  before?.bitmap.dispose();
}

const fileName = (name, type) => {
  const time = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");
  return `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "room"}-${time}.${type}`;
};
function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
const fileSize = ({ size }) => (size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`);

ext.parts = { ...ext.parts, SAVES, roomColours, paint, newCanvas, showPicture, fileName, download, fileSize };
