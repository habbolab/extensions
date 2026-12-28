const ext = oc.extension();
const FRAME = [130, 106];

// The client draws furni itself, now or when its files are there.
const pictures = new Map();
const redraws = new Set();
const keep = (item, size, data) => {
  if (!data?.width) return;
  if (size === 64 && (data.width > FRAME[0] || data.height > FRAME[1])) return draw(item, 32);
  pictures.set(item.key, data.clone());
  redraws.forEach((redraw) => redraw());
};
const draw = (item, size) => {
  const { engine } = ext.game;
  const listener = { disposed: false, imageReady: (id, data) => keep(item, size, data?.data ?? data), imageFailed: () => {} };
  const turned = new (oc.class("Vector3d"))(90);
  const result = item.wall ? engine.getWallItemImage(item.typeId, turned, size, listener, 0, null) : engine.getFurnitureImage(item.typeId, turned, size, listener);
  if (result?.data) keep(item, size, result.data);
};

const shown = new WeakMap();
const paint = (view, name, item) => {
  redraws.add(view.redraw);
  const frame = view.find(name);
  if (item && !pictures.has(item.key)) {
    pictures.set(item.key, null);
    draw(item, 64);
  }
  const picture = item && pictures.get(item.key);
  frame.visible = Boolean(picture);
  if (picture && shown.get(frame) !== picture) frame.bitmap = picture.clone();
  shown.set(frame, picture);
};

ext.parts = { ...ext.parts, paint };
