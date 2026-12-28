const ext = oc.extension();
const { TICK, newCanvas, gifOf } = ext.parts;

// Around every picture, in the pixels of the furni.
const EDGE = 2;

// The room all these frames take, so that nothing moves when one follows another.
function boundsOf(frames) {
  const left = Math.min(...frames.map((frame) => frame.x));
  const top = Math.min(...frames.map((frame) => frame.y));
  const right = Math.max(...frames.map((frame) => frame.x + frame.canvas.width));
  const bottom = Math.max(...frames.map((frame) => frame.y + frame.canvas.height));
  return { x: left - EDGE, y: top - EDGE, width: right - left + EDGE * 2, height: bottom - top + EDGE * 2 };
}
function draw(pen, frame, bounds, zoom, left = 0, top = 0) {
  pen.imageSmoothingEnabled = false;
  pen.drawImage(frame.canvas, left + (frame.x - bounds.x) * zoom, top + (frame.y - bounds.y) * zoom, frame.canvas.width * zoom, frame.canvas.height * zoom);
}
function sized(width, height, back) {
  const canvas = newCanvas(width, height);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (back) {
    pen.fillStyle = back;
    pen.fillRect(0, 0, width, height);
  }
  return [canvas, pen];
}
// One frame, `back` a colour or "" for see through.
function frameCanvas(frame, bounds, zoom, back) {
  const [canvas, pen] = sized(bounds.width * zoom, bounds.height * zoom, back);
  draw(pen, frame, bounds, zoom);
  return canvas;
}
// A row for every direction, a column for every picture of it.
function sheetCanvas(rows, zoom, back) {
  const unique = rows.map(({ frames }) => [...new Map(frames.map((frame) => [frame.mark, frame])).values()]);
  const bounds = boundsOf(unique.flat());
  const [w, h] = [bounds.width * zoom, bounds.height * zoom];
  const [canvas, pen] = sized(Math.max(...unique.map((row) => row.length)) * w, unique.length * h, back);
  unique.forEach((row, down) => row.forEach((frame, across) => draw(pen, frame, bounds, zoom, across * w, down * h)));
  return canvas;
}
function gifBlob({ frames }, zoom, back) {
  const bounds = boundsOf(frames);
  const gif = gifOf(bounds.width * zoom, bounds.height * zoom, { clear: !back });
  let time = 0;
  for (const frame of frames) {
    const canvas = frameCanvas(frame, bounds, zoom, back);
    gif.add(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data, time);
    time += frame.ticks * TICK;
  }
  return new Blob(gif.end(time), { type: "image/gif" });
}
const pngBlob = (canvas) => new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The picture is too large"))), "image/png"));

ext.parts = { ...ext.parts, boundsOf, frameCanvas, sheetCanvas, gifBlob, pngBlob };
