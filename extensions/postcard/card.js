const ext = oc.extension();

// A card is 900 by 600. A frame is the room around the photo and what it is painted with.
const WIDTH = 900;
const HEIGHT = 600;
const INK = "#1b1b1b";

const fill = (pen, colour, x, y, width, height) => {
  pen.fillStyle = colour;
  pen.fillRect(x, y, width, height);
};
function stripes(pen) {
  fill(pen, "#f4f1e8", 0, 0, WIDTH, HEIGHT);
  pen.save();
  for (let at = -HEIGHT, step = 0; at < WIDTH + HEIGHT; at += 42, step++) {
    pen.fillStyle = step % 2 ? "#c0392b" : "#2f5f9e";
    pen.beginPath();
    pen.moveTo(at, 0);
    pen.lineTo(at + 22, 0);
    pen.lineTo(at + 22 - HEIGHT, HEIGHT);
    pen.lineTo(at - HEIGHT, HEIGHT);
    pen.fill();
  }
  pen.restore();
}
function wood(pen) {
  fill(pen, "#8a5a2b", 0, 0, WIDTH, HEIGHT);
  for (let y = 3; y < HEIGHT; y += 9) fill(pen, y % 27 === 3 ? "#6f4520" : "#9a6835", 0, y, WIDTH, 2);
  fill(pen, "#4e2f14", 24, 24, WIDTH - 48, HEIGHT - 48);
}
function night(pen) {
  fill(pen, "#14141c", 0, 0, WIDTH, HEIGHT);
  fill(pen, "#d8b25a", 20, 20, WIDTH - 40, HEIGHT - 40);
  fill(pen, "#14141c", 23, 23, WIDTH - 46, HEIGHT - 46);
}

// [left, top, right, bottom] around the photo. `below` puts the message under it.
const FRAMES = {
  none: { name: "No frame", edge: [0, 0, 0, 0] },
  white: { name: "White", edge: [24, 24, 24, 24], paint: (pen) => fill(pen, "#ffffff", 0, 0, WIDTH, HEIGHT) },
  snapshot: { name: "Snapshot", edge: [28, 28, 28, 96], below: INK, paint: (pen) => fill(pen, "#fbfaf4", 0, 0, WIDTH, HEIGHT) },
  airmail: { name: "Airmail", edge: [22, 22, 22, 22], paint: stripes },
  wood: { name: "Wood", edge: [30, 30, 30, 30], paint: wood },
  night: { name: "Night", edge: [32, 32, 32, 32], title: "#f0d488", paint: night },
};
const FITS = [["fill", "Fill the card"], ["near", "Close up"], ["whole", "Whole room"]];

const areaOf = (frame) => {
  const [left, top, right, bottom] = FRAMES[frame].edge;
  return { x: left, y: top, width: WIDTH - left - right, height: HEIGHT - top - bottom };
};
// Where a photo goes in the area, and how large.
function placeOf(photo, area, fit) {
  const cover = Math.max(area.width / photo.width, area.height / photo.height);
  const share = fit === "whole" ? Math.min(area.width / photo.width, area.height / photo.height) : cover * (fit === "near" ? 1.7 : 1);
  const [width, height] = [photo.width * share, photo.height * share];
  return { x: area.x + (area.width - width) / 2, y: area.y + (area.height - height) / 2, width, height, share };
}

// Text on one line, smaller until it fits, and cut when it still does not.
function words(pen, text, x, y, width, size, colour, edge = "") {
  let shown = text;
  let px = size;
  const set = () => (pen.font = `bold ${px}px Ubuntu, sans-serif`);
  for (set(); px > size * 0.6 && pen.measureText(shown).width > width; set()) px -= 2;
  while (shown.length > 1 && pen.measureText(shown).width > width) shown = `${shown.slice(0, -4).trimEnd()}...`;
  if (edge) {
    pen.lineJoin = "round";
    pen.lineWidth = Math.max(4, px / 6);
    pen.strokeStyle = edge;
    pen.strokeText(shown, x, y);
  }
  pen.fillStyle = colour;
  pen.fillText(shown, x, y);
}

// The box of a sticker on the card, its place being its middle.
const boxOf = ({ canvas, x, y, size }) => ({ x: Math.round(x - (canvas.width * size) / 2), y: Math.round(y - (canvas.height * size) / 2), width: canvas.width * size, height: canvas.height * size });
const stickerAt = (stickers, x, y) =>
  [...stickers].reverse().find((sticker) => {
    const box = boxOf(sticker);
    return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
  }) ?? null;

function drawSticker(pen, sticker) {
  const box = boxOf(sticker);
  pen.save();
  pen.imageSmoothingEnabled = false;
  pen.translate(box.x + (sticker.flip ? box.width : 0), box.y);
  pen.scale(sticker.flip ? -1 : 1, 1);
  pen.drawImage(sticker.canvas, 0, 0, box.width, box.height);
  pen.restore();
}

// { photo, back, frame, fit, title, message, stickers }
function drawCard(canvas, { photo, back = "#000000", frame = "white", fit = "fill", title = "", message = "", stickers = [] }) {
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const { paint, below, title: titleInk = "#ffffff" } = FRAMES[frame];
  const area = areaOf(frame);
  pen.clearRect(0, 0, WIDTH, HEIGHT);
  paint?.(pen);
  fill(pen, back, area.x, area.y, area.width, area.height);
  if (photo) {
    const at = placeOf(photo, area, fit);
    pen.save();
    pen.beginPath();
    pen.rect(area.x, area.y, area.width, area.height);
    pen.clip();
    pen.imageSmoothingEnabled = at.share < 1;
    pen.drawImage(photo, at.x, at.y, at.width, at.height);
    pen.restore();
  }
  for (const sticker of stickers) drawSticker(pen, sticker);
  pen.textBaseline = "alphabetic";
  pen.textAlign = "left";
  if (title) words(pen, title, area.x + 22, area.y + 58, area.width - 44, 46, titleInk, INK);
  if (!message) return canvas;
  pen.textAlign = "center";
  if (below) words(pen, message, WIDTH / 2, HEIGHT - 36, area.width - 16, 34, below);
  else words(pen, message, WIDTH / 2, area.y + area.height - 24, area.width - 44, 32, "#ffffff", INK);
  return canvas;
}

ext.parts = { ...ext.parts, WIDTH, HEIGHT, FRAMES, FITS, areaOf, placeOf, boxOf, stickerAt, drawCard };
