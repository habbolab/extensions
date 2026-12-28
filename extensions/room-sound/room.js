const ext = oc.extension();
const { soundOf, place, blend, hum, step, thunder, hush } = ext.parts;

const KINDS = [["steps", "Footsteps"], ["sky", "Rain and wind"], ["fire", "Fireplace"], ["water", "Water"]];
const SKIES = [["weather", "With Weather"], ["rain", "Rain"], ["wind", "Wind"], ["both", "Rain and wind"]];
const VOLUMES = [0, 0.25, 0.5, 0.75, 1];
const TICK = 100;
const STRIDE = 270;
const MOST_STEPS = 5;

const kept = ext.state({ steps: 0.5, sky: 0.5, fire: 0.5, water: 0.5, source: "weather", muted: false }, { persist: "sounds" });
for (const [kind] of KINDS) if (!VOLUMES.includes(kept[kind])) kept[kind] = 0.5;
if (!SKIES.some(([each]) => each === kept.source)) kept.source = "weather";

// What is heard now, for the window: how many of each kind.
const now = ext.state({ steps: 0, fire: 0, water: 0, sky: "" });
const loud = (kind) => (kept.muted ? 0 : kept[kind]);

// Looked up, not asked with oc.extension(id): that makes an empty one, then listed as running, while Weather is off.
const weather = () => oc.sdk.contexts.get("weather")?.parts?.heard?.() ?? { kind: "", struck: 0 };
function skyNow() {
  const outside = weather();
  const rain = kept.source === "weather" ? ["rain", "thunder"].includes(outside.kind) : ["rain", "both"].includes(kept.source);
  const wind = kept.source === "weather" ? ["thunder", "snow", "leaves", "fog"].includes(outside.kind) : ["wind", "both"].includes(kept.source);
  return { rain, wind, struck: kept.source === "weather" ? outside.struck : 0 };
}

let makers = [];
let walkers = [];
const stepped = new Map();
let struck = 0;
let ticks = 0;

// Asked once a second: going through all furni every tick would be a waste.
function look() {
  const room = ext.game.room;
  makers = (room?.furni ?? []).flatMap((item) => {
    const kind = soundOf(item);
    return kind ? [{ kind, at: item }] : [];
  });
  walkers = (room?.users ?? []).filter(({ kind }) => kind !== "monsterplant");
}

function middle() {
  const canvas = ext.game.engine?.getActiveRoomActiveCanvas();
  if (!canvas) return null;
  const { _canvasWidth: width, _canvasHeight: height, displayScale: zoom } = canvas;
  const Vector3d = oc.class("Vector3d");
  return ({ x, y, z }) => {
    const point = canvas.geometry.getScreenPoint(new Vector3d(x, y, z));
    const on = (value, offset, size) => offset + (value + Math.trunc(size / canvas.scale / 2)) * zoom;
    return place(on(point.x, canvas.screenOffsetX, width), on(point.y, canvas.screenOffsetY, height), width, height, zoom);
  };
}

function footsteps(heard, time) {
  const engine = ext.game.engine;
  const category = oc.class("RoomObjectCategoryEnum").OBJECT_CATEGORY_USER;
  let walking = 0;
  for (const { index, kind } of walkers) {
    const object = engine.getRoomObject(engine.activeRoomId, index, category);
    if (object?.getModel()?.getString("figure_posture") !== "mv") continue;
    walking++;
    if (walking > MOST_STEPS || time - (stepped.get(index) ?? 0) < STRIDE) continue;
    stepped.set(index, time);
    const { gain, pan } = heard(object.getLocation());
    step(gain * loud("steps") * (kind === "pet" ? 0.35 : 0.8), pan);
  }
  now.steps = walking;
}

function furni(heard) {
  for (const kind of ["fire", "water"]) {
    const places = loud(kind) ? makers.filter((maker) => maker.kind === kind).map(({ at }) => heard(at)) : [];
    const { gain, pan } = blend(places);
    hum(kind, gain * loud(kind), pan);
    now[kind] = places.length;
  }
}

function sky() {
  const { rain, wind, struck: last } = skyNow();
  hum("rain", rain ? loud("sky") : 0);
  hum("wind", wind ? loud("sky") : 0);
  if (last && last !== struck && loud("sky")) thunder(loud("sky"));
  struck = last;
  now.sky = loud("sky") ? [rain && "rain", wind && "wind"].filter(Boolean).join(" and ") : "";
}

function tick(time = performance.now()) {
  if (document.hidden) return;
  const heard = middle();
  if (!heard) return hush();
  if (ticks++ % 10 === 0) look();
  if (loud("steps")) footsteps(heard, time);
  else now.steps = 0;
  furni(heard);
  sky();
}

let timer = null;
// Only in a room with something turned up is anything watched.
function follow(inRoom = Boolean(ext.game.room)) {
  const wanted = inRoom && KINDS.some(([kind]) => loud(kind));
  if (wanted && !timer) {
    ticks = 0;
    timer = ext.setInterval(tick, TICK);
  }
  if (wanted || !timer) return;
  timer();
  timer = null;
  stepped.clear();
  hush();
  Object.assign(now, { steps: 0, fire: 0, water: 0, sky: "" });
}
ext.own(kept.watch(() => follow()));
ext.own(oc.onMessage("RoomReady", ext.guard(() => {
  stepped.clear();
  ticks = 0;
  follow(true);
}, "a new room")));
ext.own(oc.onMessage("CloseConnection", ext.guard(() => follow(false), "leaving a room")));
follow();

ext.parts = { ...ext.parts, KINDS, SKIES, VOLUMES, kept, now };
