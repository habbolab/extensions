const ext = oc.extension();
const { roomColours, paint, newCanvas } = ext.parts;

// The share of the height each cinema bar takes, as the client draws them.
const BAR = 0.12;
const RATE = 30;
// In the order they are tried: what plays in the most places first.
const TYPES = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
const BITS = 8_000_000;

const videoType = () => TYPES.find((type) => globalThis.MediaRecorder?.isTypeSupported(type));

// The subtitle on your screen, in the lower cinema bar.
function subtitles() {
  const box = document.createElement("div");
  box.style.cssText = `position:fixed;left:0;right:0;bottom:48px;height:max(28px,calc(${BAR * 100}% - 48px));display:flex;align-items:center;justify-content:center;padding:0 16px;color:#fff;font:bold 20px Ubuntu,sans-serif;text-align:center;pointer-events:none;z-index:2147483647`;
  document.body.append(box);
  return {
    show: (text) => box.textContent !== text && (box.textContent = text),
    remove: () => box.remove(),
  };
}

// The dark around a spotlight, the way the client shades it.
function shade(pen, controller, width, height) {
  const dark = controller._darkness;
  if (!dark?.opacity) return;
  const centre = controller.darknessCenter;
  const radius = centre ? dark.radius * controller.darknessRadiusScale : 0;
  pen.save();
  pen.globalAlpha = dark.opacity;
  if (radius > 0) {
    // The light is an ellipse, so the picture is squeezed around its middle while the dark is drawn.
    const flat = dark.verticalScale;
    pen.translate(centre.x, centre.y);
    pen.scale(1, flat);
    const fill = pen.createRadialGradient(0, 0, 0, 0, 0, radius);
    const inner = Math.min(254, Math.round(dark.innerRatio)) / 255;
    fill.addColorStop(0, "rgba(0,0,0,0)");
    for (let step = 0; step <= 8; step++) {
      const share = step / 8;
      fill.addColorStop(inner + (1 - inner) * share, `rgba(0,0,0,${share ** 3 * (share * (share * 6 - 15) + 10)})`);
    }
    pen.fillStyle = fill;
    pen.fillRect(-centre.x, -centre.y / flat, width, height / flat);
  } else {
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, width, height);
  }
  pen.restore();
}

// Draws what a camera would see of the show into a video: the room, the spotlight, the bars and the subtitle.
function filmOf(canvas, controller) {
  const type = videoType();
  if (!type) throw new Error("This browser cannot record video");
  const { engine, room } = ext.game;
  const Bitmap = oc.class("BitmapData");
  const still = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
  // H.264 takes even sizes only.
  const even = (size) => Math.max(2, Math.round(size / 2) * 2);
  const output = newCanvas(even(canvas._canvasWidth), even(canvas._canvasHeight));
  let bitmap = null;
  const draw = (text) => {
    const [width, height] = [canvas._canvasWidth, canvas._canvasHeight];
    if (bitmap?.width !== width || bitmap.height !== height) {
      bitmap?.dispose();
      bitmap = new Bitmap(width, height, true, 0, false);
    }
    bitmap.fillRect(bitmap.rect, 0);
    engine.snapshotRoomCanvasToBitmap(room.id, canvas.getId(), bitmap, still, false);
    paint(output, bitmap.getSyncedSurfaceCanvas(), roomColours());
    const pen = output.getContext("2d");
    pen.globalCompositeOperation = "source-over";
    shade(pen, controller, output.width, output.height);
    const bar = Math.round(output.height * BAR * controller._letterboxProgress);
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, output.width, bar);
    pen.fillRect(0, output.height - bar, output.width, bar);
    if (!text) return;
    Object.assign(pen, { fillStyle: "#fff", font: "bold 20px Ubuntu, sans-serif", textAlign: "center", textBaseline: "middle" });
    pen.fillText(text, output.width / 2, output.height * (1 - BAR / 2), output.width - 32);
  };
  draw("");
  const stream = output.captureStream(RATE);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: BITS });
  const chunks = [];
  recorder.ondataavailable = ({ data }) => data.size && chunks.push(data);
  const stopped = new Promise((done, failed) => {
    recorder.onstop = done;
    recorder.onerror = ({ error }) => failed(error);
  });
  stopped.catch(() => {});
  recorder.start(1000);
  const drop = () => {
    if (recorder.state !== "inactive") recorder.stop();
    for (const track of stream.getTracks()) track.stop();
    bitmap?.dispose();
    bitmap = null;
  };
  return {
    draw,
    drop,
    async end() {
      drop();
      await stopped;
      return new Blob(chunks, { type: type.split(";")[0] });
    },
  };
}

ext.parts = { ...ext.parts, filmOf, subtitles };
