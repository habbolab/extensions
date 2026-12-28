const ext = oc.extension();
const { room, watchRoom, stepsOf, match, modern, heightAt, ghostly, overlay } = ext.parts;

const AHEAD = 12;

// The guide that runs: its steps, what is done of them and which one is asked for.
const guide = ext.state({ title: "", steps: [], status: [], next: null });
const skipped = new Set();
const ghosts = new Map();
let at = 0;

const layer = overlay({
  next: (pen) => {
    const step = guide.next;
    if (!step) return;
    const tile = pen.tile(step.x, step.y, step.z);
    pen.stroke([tile], { width: 4, color: 0x1f1f1f });
    pen.stroke([tile], { width: 2, color: 0x6fe07f });
  },
});

const directions = new Map();
// A furni with two sides looks the same from behind.
function turns(step, dir) {
  if (dir === step.dir) return true;
  const known = directions.get(step.name);
  return Boolean(known?.length) && !known.includes(step.dir) && dir === (step.dir + 4) % 8;
}

function clear() {
  for (const object of ghosts.values()) ghostly.remove(at, object);
  ghosts.clear();
}
// The one to place now, clear, and a few after it, faint.
function show() {
  const wanted = guide.next ? [guide.next, ...guide.steps.filter((step) => step.key > guide.next.key && !guide.status[step.key].done && !skipped.has(step.key)).slice(0, AHEAD)] : [];
  const keys = new Set(wanted.map(({ key }) => key));
  for (const [key, object] of ghosts) if (!keys.has(key)) {
    ghostly.remove(at, object);
    ghosts.delete(key);
  }
  for (const step of wanted) {
    let object = ghosts.get(step.key);
    if (!object) {
      object = ghostly.make(at, { name: step.name });
      if (!object) continue;
      ghosts.set(step.key, object);
      ghostly.place(object, step, step.dir * 45);
    }
    const known = ghostly.directions(object);
    if (known.length) directions.set(step.name, [...known].map((degrees) => Math.round(degrees / 45) % 8));
    ghostly.fade(object, step === guide.next ? 0.75 : 0.25);
  }
  layer.redraw();
}
function update() {
  if (!guide.steps.length) return;
  const status = match(guide.steps, [...room.floor.values()], turns);
  const next = guide.steps.find((step) => !status[step.key].done && !skipped.has(step.key)) ?? null;
  Object.assign(guide, { status, next });
  show();
}

function stop() {
  clear();
  layer.show(false);
  skipped.clear();
  Object.assign(guide, { title: "", steps: [], status: [], next: null });
}
function start(record, spot) {
  stop();
  const steps = stepsOf(record, spot, { renamed: modern, height: (x, y) => heightAt(x, y) });
  if (!steps.length) throw new Error("There is no floor furni in it");
  if (steps.some(({ x, y }) => heightAt(x, y) === null)) throw new Error("It does not fit there");
  at = room.id;
  layer.show(true);
  Object.assign(guide, { title: record.title, steps });
  update();
}
function skip() {
  if (!guide.next) return;
  skipped.add(guide.next.key);
  update();
}

// Many furni can change at once.
let soon = null;
watchRoom((type) => {
  if (type === "room" && room.id !== at) return stop();
  soon ??= ext.setTimeout(() => {
    soon = null;
    update();
  }, 150);
});
ghostly.onArrival(() => guide.steps.length && show());
ext.own(clear);
// What a ghost covers can be clicked, so a furni can be put on the very spot.
ext.wrap("RoomObjectEventHandler", "processRoomCanvasMouseEvent", function (next, event, object, geometry) {
  if (!ghostly.isGhost(object)) return next(event, object, geometry);
});

Object.assign(ext.parts, { guide, skipped, start, stopGuide: stop, skip });
