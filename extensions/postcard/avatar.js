const ext = oc.extension();

// Draws an avatar outside a room, with the parts and offsets the room uses.
const MAX_FRAMES = 96;
const WAIT = 15_000;
const renderer = () => ext.ui.windowManager?.avatarRenderer ?? null;

const canvasOf = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

// The actions of a pose, in the order the room adds them.
function actionsOf({ posture = "std", gesture = "", dance = 0, sign = -1, hand = 0, action = "", effect = 0 }) {
  const list = [["posture", posture]];
  if (gesture) list.push(["gest", gesture]);
  if (dance > 0) list.push(["dance", dance]);
  if (sign >= 0) list.push(["sign", sign]);
  if (hand > 0) list.push(["cri", hand]);
  if (hand > 0 && action === "drink") list.push(["usei", hand]);
  if (action === "jump") list.push(["dance", 2]);
  else if (action === "67") list.push(["dance", "sixseven"]);
  else if (action && action !== "drink") list.push([action]);
  if (effect > 0) list.push(["fx", effect]);
  return list;
}

// Sitting and lying only go some ways, as in a room.
function facing(posture, direction) {
  if (posture === "lay") return direction === 0 || direction === 4 ? 4 : 2;
  return posture === "sit" ? direction - (direction % 2) : direction;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const loopOf = (count, moves) => (moves || count > 1 ? Math.min(MAX_FRAMES, (Math.max(1, count) * 4) / gcd(Math.max(1, count), 4)) : 1);

// What is on screen for the frame the image is at: [{ canvas, x, y, depth, ink }]
function layers(image, posture, scale) {
  const parts = [];
  const direction = image.getDirection();
  const offsets = image.getCanvasOffsets();
  const [across, down] = offsets?.length >= 3 ? offsets : [0, 0];
  const lift = posture === "sit" || posture === "lay" ? scale / 2 : 0;
  let body = { x: 0, y: 0 };
  for (const sprite of image.getSprites() ?? []) {
    const layer = image.getLayerData(sprite);
    let x = sprite.getDirectionOffsetX(direction) + (layer?.dx ?? 0);
    let y = sprite.getDirectionOffsetY(direction) + (layer?.dy ?? 0);
    if (sprite.id === "avatar") {
      body = { x, y };
      continue;
    }
    const turned = (((sprite.hasDirections ? direction : 0) + (layer?.directionOffset ?? 0)) % 8 + 8) % 8;
    const asset = image.getAsset(`${image.getScale()}_${sprite.member}_${turned}_${layer?.animationFrame ?? 0}`);
    const bitmap = asset?.content;
    if (!bitmap) continue;
    parts.push({
      canvas: bitmap.getSyncedSurfaceCanvas(),
      x: -asset.offset.x - scale / 2 + x,
      y: -asset.offset.y + y + (sprite.hasStaticY ? 0 : lift),
      depth: sprite.getDirectionOffsetZ(direction),
      ink: sprite.ink,
    });
  }
  const whole = image.getImageWithCroppedTop("full", false);
  if (whole) parts.push({ canvas: whole.getSyncedSurfaceCanvas(), x: across - whole.width / 2 + body.x, y: Math.trunc(scale / 4 - whole.height + down + lift) + body.y, depth: 0 });
  return parts.sort((a, b) => a.depth - b.depth);
}

// The room adds the light of some layers to what is behind them. A see through picture has nothing behind, so black
// becomes see through and the rest as strong as it is bright.
function glow(pixels) {
  for (let at = 0; at < pixels.length; at += 4) {
    const most = Math.max(pixels[at], pixels[at + 1], pixels[at + 2]);
    if (most) for (let part = 0; part < 3; part++) pixels[at + part] = Math.round((pixels[at + part] * 255) / most);
    pixels[at + 3] = Math.round((pixels[at + 3] * most) / 255);
  }
  return pixels;
}
function lit(source) {
  const canvas = canvasOf(source.width, source.height);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(source, 0, 0);
  const picture = pen.getImageData(0, 0, canvas.width, canvas.height);
  glow(picture.data);
  pen.putImageData(picture, 0, 0);
  return canvas;
}

// How many frames it takes before the first ones come again.
function periodOf(keys) {
  for (let period = 1; period < keys.length; period++)
    if (keys.length % period === 0 && keys.every((key, at) => key === keys[at % period])) return period;
  return keys.length;
}

// One frame, cut to what it draws: { canvas, x, y }
function compose(parts) {
  if (!parts.length) return null;
  const left = Math.floor(Math.min(...parts.map((part) => part.x)));
  const top = Math.floor(Math.min(...parts.map((part) => part.y)));
  const right = Math.ceil(Math.max(...parts.map((part) => part.x + part.canvas.width)));
  const bottom = Math.ceil(Math.max(...parts.map((part) => part.y + part.canvas.height)));
  const canvas = canvasOf(right - left, bottom - top);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  for (const part of parts) pen.drawImage(part.ink === 33 ? lit(part.canvas) : part.canvas, Math.round(part.x) - left, Math.round(part.y) - top);
  return { canvas, x: left, y: top };
}

// The box around everything that is not see through.
function boundsOf(pictures) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { canvas, x, y } of pictures) {
    const { width, height } = canvas;
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    for (let row = 0; row < height; row++)
      for (let column = 0; column < width; column++)
        if (data[(row * width + column) * 4 + 3]) {
          left = Math.min(left, x + column);
          right = Math.max(right, x + column + 1);
          top = Math.min(top, y + row);
          bottom = Math.max(bottom, y + row + 1);
        }
  }
  return right > left ? { left, top, width: right - left, height: bottom - top } : null;
}

// Waits until the clothes and the effect of a pose are there, and gives the image of them.
function imageOf(pose) {
  return new Promise((done, failed) => {
    const all = renderer();
    if (!all?.isReady) return failed(new Error("Avatars are not ready yet"));
    let image = null;
    let over = false;
    const finish = (error) => {
      if (over) return;
      over = true;
      late();
      listener.disposed = true;
      if (error) failed(error);
      else done(image);
    };
    const attempt = () => {
      if (over) return;
      image?.dispose();
      image = all.createAvatarImage(pose.figure, "h", pose.gender, listener);
      if (!image || image.isPlaceholder()) return;
      const effects = all._effectAssetDownloadManager;
      if (pose.effect > 0 && effects && !effects.isReady(pose.effect)) return effects.loadEffectData(pose.effect, listener);
      finish();
    };
    const listener = { disposed: false, avatarImageReady: () => attempt(), avatarEffectReady: () => attempt() };
    const late = ext.setTimeout(() => {
      image?.dispose();
      finish(new Error("The avatar did not load"));
    }, WAIT);
    ext.guard(attempt, "drawing an avatar")();
  });
}

// { width, height, frames: [canvas] } of a pose, all frames of one size. One frame when nothing moves.
async function renderAvatar(pose) {
  const image = await imageOf(pose);
  try {
    const posture = pose.posture ?? "std";
    const direction = facing(posture, pose.direction ?? 2);
    image.setDirection("full", direction);
    image.setDirection("head", (direction + (pose.head ?? 0) + 8) % 8);
    image.initActionAppends();
    for (const action of actionsOf(pose)) image.appendAction(...action);
    image.endActionAppends();
    const count = loopOf(image._animationFrameCount ?? 1, image.isAnimating());
    const drawn = [];
    for (let at = 0; at < count; at++) {
      if (at) image.updateAnimationByFrames(1);
      const picture = compose(layers(image, posture, 64));
      if (picture) drawn.push(picture);
    }
    const bounds = boundsOf(drawn);
    if (!bounds) throw new Error("There is nothing to draw");
    const frames = drawn.map(({ canvas, x, y }) => {
      const frame = canvasOf(bounds.width, bounds.height);
      frame.getContext("2d", { willReadFrequently: true }).drawImage(canvas, x - bounds.left, y - bounds.top);
      return frame;
    });
    return { width: bounds.width, height: bounds.height, frames: frames.slice(0, periodOf(frames.map((frame) => frame.toDataURL()))) };
  } finally {
    image.dispose();
  }
}

// The same pixels, larger and without blur.
function enlarge(source, times) {
  if (times === 1) return source;
  const canvas = canvasOf(source.width * times, source.height * times);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.imageSmoothingEnabled = false;
  pen.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

ext.parts = { ...ext.parts, renderAvatar, enlarge, actionsOf, facing, loopOf, periodOf, glow };
