const ext = oc.extension();
const { layer, floorOf, toward, facing, apart, mood, load, posturesOf, lookOf, onVisit } = ext.parts;

const STEP = 500;
const TICK = 100;
const IDLE = 60_000;
const MOMENT = 1800;
const LOOK_AGAIN = 2000;

const kept = ext.state({ on: false, kind: "dog", colour: 0 }, { persist: true });
const now = ext.state({ here: false, doing: "" });
const local = layer(1022);

let pet = null;
let floor = null;
let looked = 0;
let steppedAt = 0;
let you = null;
let behind = null;
let still = 0;
let moment = null;
let shown = "";
let asleep = false;

const engine = () => ext.game.engine;
const DOING = { std: "", sit: "Sitting", lay: "Lying down", slp: "Sleeping", dnc: "Dancing", pla: "Playing", jmp: "Jumping", wag: "Happy" };

// What you do right now, as the room shows it.
function mine() {
  const me = ext.game.me;
  if (me?.index === undefined) return null;
  const object = engine().getRoomObject(engine().activeRoomId, me.index, oc.class("RoomObjectCategoryEnum").OBJECT_CATEGORY_USER);
  const model = object?.getModel();
  if (!model) return null;
  const at = object.getLocation();
  return { x: Math.round(at.x), y: Math.round(at.y), posture: model.getString("figure_posture"), dancing: model.getNumber("figure_dance") > 0, waving: model.getNumber("figure_expression") === 1 };
}

function remove() {
  local.clear();
  pet = null;
  now.here = false;
  now.doing = "";
}

function arrive(self) {
  const look = lookOf(kept.kind, kept.colour);
  if (!look) return load(kept.kind, () => ext.parts.petLoaded?.());
  const spot = toward(floor.tiles, self, self) ?? { x: self.x, y: self.y, z: floor.z(self.x, self.y) };
  pet = local.body(engine().activeRoomId, look, spot, facing(spot, self));
  if (!pet) return;
  shown = "std";
  asleep = false;
  now.here = true;
}

// A short reaction on top of whatever it is doing: a gesture, or a posture it knows.
function react({ gesture = "", postures = [], dir } = {}) {
  if (!pet) return;
  still = performance.now();
  const posture = postures.find((each) => posturesOf(kept.kind).includes(each));
  moment = { until: performance.now() + MOMENT, posture, gesture };
  if (dir !== undefined && pet.at) pet.place(pet.at, dir);
  if (gesture) pet.gesture(gesture);
}

function step() {
  const self = kept.on && ext.game.room ? mine() : null;
  if (!self) return void (pet && remove());
  const time = performance.now();
  if (!floor || time - looked > LOOK_AGAIN) {
    floor = floorOf();
    looked = time;
  }
  if (pet && !pet.alive()) remove();
  if (!pet) return arrive(self);
  if (!you || you.x !== self.x || you.y !== self.y) {
    behind = you;
    you = { x: self.x, y: self.y };
    still = time;
  }
  if (moment && time > moment.until) {
    if (moment.gesture) pet.gesture("");
    moment = null;
  }
  const walking = time - steppedAt < STEP;
  if (walking) return;
  const next = toward(floor.tiles, pet.at, you, behind);
  if (next) {
    const dir = facing(pet.at, next);
    steppedAt = time;
    shown = "mv";
    pet.sleep(false);
    asleep = false;
    if (next.jump) return pet.place(next, facing(next, you));
    pet.posture("mv");
    pet.walk(next, dir);
    now.doing = "Coming";
    return;
  }
  const idle = time - still > IDLE;
  const wanted = moment?.posture ?? mood({ posture: self.posture, dancing: self.dancing, idle }, posturesOf(kept.kind));
  if (wanted !== shown) {
    // Sitting and lying only look right on an even side.
    pet.place(pet.at, facing(pet.at, you) & ~1);
    pet.posture(wanted);
    if (lookOf(kept.kind, 0)?.type === "user") pet.dance(self.dancing ? 1 : 0);
    shown = wanted;
  }
  if (asleep !== idle) pet.sleep((asleep = idle));
  now.doing = idle ? "Sleeping" : (DOING[wanted] ?? "");
}

let timer = null;
function follow() {
  if (kept.on && !timer) {
    still = performance.now();
    timer = ext.setInterval(step, TICK);
  }
  if (kept.on || !timer) return;
  timer();
  timer = null;
  remove();
}
// A pet that was asked for is made again from scratch.
const renew = () => {
  remove();
  follow();
};

onVisit((named) => {
  if (named) return;
  remove();
  floor = you = behind = null;
});
ext.game.on("message", ({ user, text }) => {
  const me = ext.game.me;
  if (!pet || !me || !user) return;
  if (user.index === me.index) {
    react({ postures: ["spk"] });
    return pet.talk(2);
  }
  if (text.toLowerCase().includes(me.name.toLowerCase())) react({ gesture: "sml", dir: facing(pet.at, user) });
});
ext.game.on("userJoin", ({ user }) => pet && apart(pet.at, user) > 0 && react({ dir: facing(pet.at, user) }));
let waved = false;
ext.setInterval(() => {
  const self = pet && mine();
  if (self?.waving && !waved) react({ gesture: "wav", postures: ["jmp", "wag"] });
  waved = Boolean(self?.waving);
}, 300);

const treat = () => react({ gesture: "joy", postures: ["eat", "jmp"] });
const come = () => {
  behind = null;
  still = performance.now();
  if (pet) pet.place(toward(floor.tiles, { x: -9, y: -9 }, you, null) ?? pet.at, pet.object.getDirection().x / 45);
};

ext.own(kept.watch(follow));
follow();

ext.parts = { ...ext.parts, kept, now, renew, treat, come, pet: () => pet };
