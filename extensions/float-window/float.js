const ext = oc.extension();
const { roomColours, paint, newCanvas } = ext.parts;

const WIDE = 640;
const HIGH = 480;
const FRAME_MS = 66;
const LINES = 4;
const STAYS = 60_000;

const options = ext.state({ lines: true }, { persist: "options" });
const state = ext.state({ floating: false, problem: "" });

const output = newCanvas(WIDE, HIGH);
const room = newCanvas(1, 1);
let bitmap = null;

// The last things said, for the lines over the picture.
let said = [];
const plain = (text) => String(text).replace(/<[^>]*>/g, " ").replace(/@(?:red|orange|yellow|green|cyan|blue|purple|pink)@ ?/g, "").replace(/\s+/g, " ").trim();
ext.game.on("message", ({ type, user, text }) => {
  const words = plain(text);
  if (words) said = [...said, { name: user?.name ?? "", text: words, whisper: type === "whisper", at: Date.now() }].slice(-LINES);
});
ext.game.on("roomLeave", () => (said = []));

// The part of the screen the room is in, without the windows and bars of the game.
function look() {
  const engine = ext.game.engine;
  const canvas = ext.game.room && engine.getActiveRoomActiveCanvas();
  if (!canvas) return null;
  const [width, height] = [canvas._canvasWidth, canvas._canvasHeight];
  if (bitmap?.width !== width || bitmap.height !== height) {
    bitmap?.dispose();
    bitmap = new (oc.class("BitmapData"))(width, height, true, 0, false);
    Object.assign(room, { width, height });
  }
  bitmap.fillRect(bitmap.rect, 0);
  engine.snapshotRoomCanvasToBitmap(ext.game.room.id, canvas.getId(), bitmap, { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }, false);
  const colours = roomColours();
  paint(room, bitmap.getSyncedSurfaceCanvas(), { ...colours, back: colours.back ?? 0 });
  return cropOf(engine.getActiveRoomBoundingRectangle(canvas.getId()), width, height);
}
// The room as far as it is on the screen, or the whole screen when there is nothing to go by.
function cropOf(box, width, height) {
  if (!box) return [0, 0, width, height];
  const [left, top] = [Math.max(0, Math.floor(box.left)), Math.max(0, Math.floor(box.top))];
  const [right, bottom] = [Math.min(width, Math.ceil(box.right)), Math.min(height, Math.ceil(box.bottom))];
  return right - left > 40 && bottom - top > 40 ? [left, top, right - left, bottom - top] : [0, 0, width, height];
}

function cut(pen, text, width) {
  if (pen.measureText(text).width <= width) return text;
  let end = text.length;
  while (end && pen.measureText(`${text.slice(0, end)}...`).width > width) end--;
  return `${text.slice(0, end)}...`;
}
function write(pen) {
  const shown = said.filter(({ at }) => Date.now() - at < STAYS);
  shown.forEach(({ name, text, whisper }, at) => {
    const y = HIGH - 8 - (shown.length - at) * 28;
    pen.font = "bold 18px Ubuntu, sans-serif";
    const lead = name ? `${name}: ` : "";
    const led = pen.measureText(lead).width;
    pen.font = "18px Ubuntu, sans-serif";
    const words = cut(pen, text, WIDE - 28 - led);
    pen.fillStyle = "rgba(0, 0, 0, 0.72)";
    pen.fillRect(8, y, led + pen.measureText(words).width + 12, 26);
    pen.fillStyle = whisper ? "#b8b8b8" : "#ffffff";
    pen.fillText(words, 14 + led, y + 19);
    pen.font = "bold 18px Ubuntu, sans-serif";
    pen.fillText(lead, 14, y + 19);
  });
}

function draw() {
  const crop = look();
  const pen = output.getContext("2d");
  pen.fillStyle = "#000000";
  pen.fillRect(0, 0, WIDE, HIGH);
  if (!crop) {
    pen.fillStyle = "#ffffff";
    pen.font = "bold 24px Ubuntu, sans-serif";
    pen.textAlign = "center";
    pen.fillText("Not in a room", WIDE / 2, HIGH / 2);
    pen.textAlign = "left";
    return;
  }
  const [x, y, width, height] = crop;
  const share = Math.min(WIDE / width, HIGH / height);
  const [w, h] = [width * share, height * share];
  pen.imageSmoothingQuality = "high";
  pen.drawImage(room, x, y, width, height, (WIDE - w) / 2, (HIGH - h) / 2, w, h);
  if (options.lines) write(pen);
}

// A worker keeps the time: the timers of a page that is out of sight are held back.
function ticker(run) {
  try {
    const address = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${FRAME_MS});`], { type: "text/javascript" }));
    const worker = new Worker(address);
    worker.onmessage = run;
    // Safari reads the address only after this, so it is let go at the end.
    return () => {
      worker.terminate();
      URL.revokeObjectURL(address);
    };
  } catch {
    return ext.setInterval(run, FRAME_MS);
  }
}

// The video that floats. It stays on the page while the window is closed.
let video = null;
let stopTicking = null;
const floating = () => Boolean(video) && (document.pictureInPictureElement === video || video.webkitPresentationMode === "picture-in-picture");
const webkit = () => Boolean(video?.webkitSupportsPresentationMode?.("picture-in-picture"));
const able = () => Boolean(document.pictureInPictureEnabled && video?.requestPictureInPicture) || webkit();
const why = () => (globalThis.openclientLaunch ? "The launcher cannot float a window" : "This browser cannot float a window");

function start() {
  if (video) return;
  state.problem = "";
  const tick = ext.guard(draw, "drawing the floating room");
  tick();
  video = Object.assign(document.createElement("video"), { muted: true, defaultMuted: true, playsInline: true, autoplay: true });
  video.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0;pointer-events:none;";
  video.srcObject = output.captureStream?.(1000 / FRAME_MS) ?? null;
  document.body.append(video);
  video.play()?.catch(() => {});
  const changed = () => {
    state.floating = floating();
    if (!state.floating) rest();
  };
  for (const type of ["enterpictureinpicture", "leavepictureinpicture", "webkitpresentationmodechanged"]) video.addEventListener(type, changed);
  stopTicking = ticker(tick);
}
function stop() {
  if (!video) return;
  if (floating()) leave();
  stopTicking?.();
  for (const track of video.srcObject?.getTracks() ?? []) track.stop();
  video.srcObject = null;
  video.remove();
  video = stopTicking = null;
  bitmap?.dispose();
  bitmap = null;
  state.floating = false;
}
// Nothing is drawn when nothing shows it.
let open = false;
const rest = () => !open && !floating() && stop();

const failed = () => (state.problem = "The browser did not float it, press again");
// Called straight from a click: a browser floats a video for nothing else.
function float() {
  state.problem = "";
  if (!able()) return void (state.problem = why());
  video.play()?.catch(() => {});
  try {
    if (webkit()) video.webkitSetPresentationMode("picture-in-picture");
    else video.requestPictureInPicture().catch(failed);
  } catch {
    failed();
  }
}
function leave() {
  if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
  else video.webkitSetPresentationMode?.("inline");
}

const view = ext.ui.html(
  {
    title: "Float window",
    width: 440,
    height: 420,
    watch: [options, state],
    onOpen: () => {
      open = true;
      start();
      view.refresh();
    },
    onClose: () => {
      open = false;
      rest();
    },
  },
  (h, v) => {
    output.style.cssText = "display:block;width:100%;aspect-ratio:4/3;background:#000;";
    const button = h("button", { class: "oc-button oc-primary", onclick: () => (floating() ? leave() : float()) });
    const note = h("span", { class: "oc-muted" });
    const lines = h("input", { type: "checkbox", onchange: (event) => (options.lines = event.target.checked) });
    v.effect(() => {
      button.textContent = state.floating ? "Stop floating" : "Float";
      button.disabled = Boolean(video) && !able();
      note.textContent = state.problem || (video && !able() ? why() : state.floating ? "Floating" : "");
      lines.checked = options.lines;
    });
    return h("div", { class: "oc-pad oc-stack" }, output, h("div", { class: "oc-row" }, button, h("label", { class: "oc-row" }, lines, "Chat lines"), h("span", { class: "oc-grow" }), note));
  },
);
ext.ui.command(":float", () => view.toggle());
ext.ui.menu("Float window", () => view.open());
ext.own(stop);
// Whether a video can float is only known once it has a picture.
ext.setInterval(() => open && view.refresh(), 1000);

ext.parts = { ...ext.parts, view, state, options, float, cropOf, plain, said: () => said, video: () => video, output };
