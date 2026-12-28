const ext = oc.extension();
const { takeCamera, gifOf, roomColours, paint, newCanvas, roomName, onVisit, fileName } = ext.parts;

const RATES = { video: 30, gif: 10 };
// In the order they are tried: what plays in the most places first.
const TYPES = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
const BITS = 8_000_000;

const videoType = () => TYPES.find((type) => globalThis.MediaRecorder?.isTypeSupported(type));

// Draws the room as it is on screen, without the windows and bars of the game.
function screenOf(canvas) {
  const engine = ext.game.engine;
  const Bitmap = oc.class("BitmapData");
  const still = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
  let bitmap = null;
  return () => {
    const [width, height] = [canvas._canvasWidth, canvas._canvasHeight];
    if (bitmap?.width !== width || bitmap.height !== height) {
      bitmap?.dispose();
      bitmap = new Bitmap(width, height, true, 0, false);
    }
    bitmap.fillRect(bitmap.rect, 0);
    engine.snapshotRoomCanvasToBitmap(ext.game.room.id, canvas.getId(), bitmap, still, false);
    return bitmap.getSyncedSurfaceCanvas();
  };
}

// Writes what is on a canvas to a video file, or to a GIF.
function writerOf(format, canvas) {
  if (format === "gif") {
    const gif = gifOf(canvas.width, canvas.height);
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    return {
      frame: (time) => gif.add(pen.getImageData(0, 0, canvas.width, canvas.height).data, time),
      end: async (time) => new Blob(gif.end(time), { type: "image/gif" }),
      drop: () => {},
    };
  }
  const type = videoType();
  const stream = canvas.captureStream(RATES.video);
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
  };
  return {
    frame: () => {},
    async end() {
      drop();
      await stopped;
      return new Blob(chunks, { type: type.split(";")[0] });
    },
    drop,
  };
}

// The recording that runs, and the last one made.
const tape = ext.state({ running: null, made: null });

function record({ mode, user, format, seconds, share }) {
  if (tape.running) return;
  const { engine, room } = ext.game;
  const canvas = room && engine.getActiveRoomActiveCanvas();
  if (!canvas) throw new Error("Go into a room first");
  if (format === "video" && !videoType()) throw new Error("This browser cannot record video, choose GIF");
  // H.264 takes even sizes only.
  const even = (size) => Math.max(2, Math.round((size * share) / 2) * 2);
  const output = newCanvas(even(canvas._canvasWidth), even(canvas._canvasHeight));
  output.getContext("2d", { willReadFrequently: format === "gif" }).imageSmoothingQuality = "high";
  const screen = screenOf(canvas);
  // A window that changes size during a recording keeps its shape, in the middle.
  const draw = () => {
    const seen = screen();
    const [width, height] = [seen.width * share, seen.height * share];
    paint(output, seen, roomColours(), (output.width - width) / 2, (output.height - height) / 2, width, height);
  };
  const camera = takeCamera({ mode, user, seconds });
  let writer;
  try {
    canvas.render(-1, true);
    draw();
    writer = writerOf(format, output);
    writer.frame(0);
  } catch (error) {
    writer?.drop();
    camera.release();
    throw error;
  }
  const started = performance.now();
  const name = roomName();
  let last = 0;
  const stopTicking = ext.setInterval(() => {
    const time = performance.now() - started;
    if (time >= seconds * 1000 || ext.game.room?.id !== room.id) return stop();
    try {
      draw();
      writer.frame(time);
      // What is drawn next shows the camera where it is moved to now.
      camera.step(time, time - last);
    } catch (error) {
      stop();
      throw error;
    }
    last = time;
    tape.running = { ...tape.running, time };
  }, 1000 / RATES[format]);
  // Turning the extension off runs these, and so does calling them here.
  const giveBack = ext.own(camera.release);
  const closeWriter = ext.own(writer.drop);
  async function finish() {
    stopTicking();
    giveBack();
    const time = Math.min(performance.now() - started, seconds * 1000);
    tape.running = { ...tape.running, writing: true };
    try {
      const blob = await writer.end(time);
      const type = blob.type === "video/mp4" ? "mp4" : blob.type === "video/webm" ? "webm" : "gif";
      tape.made = { blob, name: fileName(name, type), type, seconds: time / 1000, width: output.width, height: output.height, frame: output, version: started };
    } finally {
      closeWriter();
      tape.running = null;
    }
  }
  let ending = null;
  const stop = () => (ending ??= ext.guard(finish, "writing the recording")());
  tape.running = { time: 0, seconds, frame: output, stop, writing: false };
}
onVisit((named) => !named && tape.running?.stop());

ext.parts = { ...ext.parts, tape, record };
