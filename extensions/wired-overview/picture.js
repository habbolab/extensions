const ext = oc.extension();
const { data } = ext.parts;

const [W, H] = [130, 106];
const EDGE = 6;
const RISE = 32;
const SMALLEST = 0.5;
const TRIES = 60;

const images = new Map();
// The first time a furni is asked for, the client starts to load it and gives a stand-in.
const imageOf = (name) => {
  if (images.has(name)) return images.get(name);
  const { engine } = ext.game;
  const [base, color = 0] = name.split("*");
  const type = data()?.getFloorItemDataByName(base, Number(color));
  const bitmap = type && engine.getFurnitureImage(type.id, new (oc.class("Vector3d"))(90), 64, null)?.data;
  if (!bitmap || !engine.isRoomContentTypeLoaded(base)) return null;
  bitmap.flushPixelsToCanvas();
  images.set(name, bitmap._surfaceCanvas);
  return bitmap._surfaceCanvas;
};

// A stack the way it stands in the room, from the bottom up. Of a high one, the part around the chosen box.
function drawing(boxes, chosen) {
  const parts = boxes.map(({ id, name, z }) => ({ id, at: (z / 100) * RISE, image: imageOf(name) }));
  const there = parts.filter(({ image }) => image);
  if (!there.length) return { done: false, source: "" };
  const bottom = there[0].at;
  const top = Math.max(...there.map(({ at, image }) => at + image.height));
  const middle = there.find(({ id }) => id === chosen);
  const scale = Math.max(SMALLEST, Math.min(1, (H - EDGE * 2) / (top - bottom)));
  const room = H / scale - EDGE * 2;
  const low = top - bottom <= room ? (top + bottom - room) / 2 : Math.max(bottom, Math.min(top - room, middle ? middle.at + middle.image.height / 2 - room / 2 : bottom));
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const pen = canvas.getContext("2d");
  pen.scale(scale, scale);
  for (const { id, at, image } of there) {
    pen.globalAlpha = middle && id !== chosen ? 0.4 : 1;
    pen.drawImage(image, Math.round((W / scale - image.width) / 2), Math.round(H / scale - EDGE - (at - low) - image.height));
  }
  return { done: there.length === parts.length, source: canvas.toDataURL() };
}

let last = { key: "", source: "", tries: 0, done: false };
// Gives what there is, and draws again until every box has its picture.
function pictureOf(stack, chosen, again) {
  const key = `${stack.boxes.map(({ id, z }) => `${id}:${z}`).join()} ${chosen}`;
  if (last.key === key && (last.done || last.tries > TRIES)) return last.source;
  const tries = last.key === key ? last.tries + 1 : 0;
  last = { key, tries, ...drawing(stack.boxes, chosen) };
  if (!last.done) ext.setTimeout(again, 500);
  return last.source;
}

Object.assign(ext.parts, { pictureOf });
