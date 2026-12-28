const ext = oc.extension();

// Pictures in the room itself: part of its canvas, so they scroll and zoom with it, stay under the windows and take no mouse.
//   parts   { name: (pen) => draws it }, each drawn again only when asked or when the room is seen another way
//   wanted  asked every frame while shown: false takes the pictures away, and then `closed` is run
function overlay(parts, { wanted = () => true, closed } = {}) {
  const names = Object.keys(parts);
  const dirty = new Set();
  let sprites = {};
  let canvas = null;
  let seen = "";
  let unwrap = null;

  const clear = () => {
    for (const sprite of Object.values(sprites)) sprite.parent?.removeChild(sprite);
    sprites = {};
    canvas = null;
  };
  const attach = (to) => {
    clear();
    const Sprite = to.display.constructor;
    for (const name of names) {
      sprites[name] = Object.assign(new Sprite(), { mouseEnabled: false, mouseChildren: false });
      to.display.addChild(sprites[name]);
    }
    canvas = to;
    seen = "";
  };
  const penFor = (sprite) => {
    const Vector3d = oc.class("Vector3d");
    const graphics = sprite.graphics.pixiObject;
    const midX = Math.trunc(canvas.width / canvas.scale / 2);
    const midY = Math.trunc(canvas.height / canvas.scale / 2);
    const point = (x, y, z) => {
      const at = canvas.geometry.getScreenPoint(new Vector3d(x, y, z));
      return [Math.round(at?.x ?? 0) + midX, Math.round(at?.y ?? 0) + midY];
    };
    // The outline of `w` by `h` tiles from tile x, y.
    const tile = (x, y, z, w = 1, h = 1) => [[0, 0], [w, 0], [w, h], [0, h]].flatMap(([a, b]) => point(x + a - 0.5, y + b - 0.5, z));
    // A shape is [x, y, x, y, ...].
    const stroke = (shapes, style, closed = true) => {
      for (const shape of shapes) graphics.poly(shape, closed);
      if (shapes.length) graphics.stroke(style);
    };
    const fill = (shapes, style) => {
      for (const shape of shapes) graphics.poly(shape);
      if (shapes.length) graphics.fill(style);
    };
    const rects = (list, style) => {
      for (const rect of list) graphics.rect(...rect);
      if (list.length) graphics.fill(style);
    };
    return { zoom: canvas.scale, point, tile, stroke, fill, rects };
  };

  const paint = ext.guard((current) => {
    if (current !== ext.game.engine?.getActiveRoomActiveCanvas()) return;
    if (!wanted()) {
      show(false);
      return closed?.();
    }
    if (current !== canvas) attach(current);
    const now = `${current.geometry.updateId} ${current.width} ${current.height} ${current.scale}`;
    if (now !== seen) for (const name of names) dirty.add(name);
    seen = now;
    if (!dirty.size) return;
    const due = [...dirty];
    dirty.clear();
    for (const name of due) {
      sprites[name].graphics.clear();
      parts[name](penFor(sprites[name]));
    }
  }, "drawing in the room");

  function show(on) {
    if (on === Boolean(unwrap)) return;
    if (on) {
      unwrap = ext.wrap("RoomSpriteCanvas", "render", function (next, ...args) {
        next(...args);
        paint(this);
      });
    } else {
      unwrap();
      unwrap = null;
      clear();
    }
  }
  ext.own(clear);

  return {
    show,
    // Drawn on the next frame. Without names, all of them.
    redraw: (...which) => (which.length ? which : names).forEach((name) => dirty.add(name)),
  };
}

ext.parts = { ...ext.parts, overlay };
