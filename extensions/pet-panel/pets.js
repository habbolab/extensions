const ext = oc.extension();

const ANSWER = 3000;
const PAUSE = 300;
// The game lets the buttons rest for a moment too.
const REST = 1000;

const state = ext.state({ version: 0, sent: 0 });
const info = new Map();
const commands = new Map();
const failed = new Set();
const changed = () => state.version++;

const roomId = () => ext.game.room?.id ?? 0;
const dataOf = (user) => ext.game.session?.userDataManager?.getUserDataByIndex(user.index);
// Your own pets in this room, with what is known of each.
const pets = () =>
  (ext.game.room?.users ?? [])
    .filter((user) => user.kind === "pet" && dataOf(user)?.ownerId === ext.game.me?.id)
    .map((user) => ({ ...user, level: info.get(user.id)?.level ?? dataOf(user)?.petLevel ?? 0, info: info.get(user.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));

// The fields are copied: what is handed out is read again for the next pet.
const KEPT = {
  PetInfo: ["petId", "level", "maxLevel", "experience", "experienceRequiredToLevel", "energy", "maxEnergy", "nutrition", "maxNutrition"],
  PetCommands: ["petId", "enabledCommands"],
};

// One question at a time. Its answer is kept from the game, which would open its own panel for it.
let waiting = null;
const answer = (name, message) => {
  if (waiting?.name !== name || waiting.id !== message.values.petId) return;
  message.block();
  waiting.done(Object.fromEntries(KEPT[name].map((key) => [key, message.values[key]])));
};
ext.packets.intercept("in", "PetInfo", (message) => answer("PetInfo", message));
ext.packets.intercept("in", "PetCommands", (message) => answer("PetCommands", message));

const question = (name, send, id) =>
  new Promise((done) => {
    const over = (values) => {
      stop();
      waiting = null;
      done(values);
    };
    const stop = ext.setTimeout(() => over(null), ANSWER);
    waiting = { name, id, done: over };
    ext.packets.send(send, id);
  });

const queue = new Map();
let asking = false;
const run = async () => {
  if (asking) return;
  asking = true;
  while (queue.size) {
    const [key, { name, send, id, keep }] = queue.entries().next().value;
    const room = roomId();
    const values = await question(name, send, id);
    queue.delete(key);
    if (room !== roomId()) continue;
    if (values) keep.set(id, values);
    failed[values ? "delete" : "add"](key);
    changed();
    await new Promise((done) => ext.setTimeout(done, PAUSE));
  }
  asking = false;
};
const want = (name, send, id, keep, again) => {
  const key = `${name} ${id}`;
  if (queue.has(key) || (!again && (keep.has(id) || failed.has(key)))) return;
  queue.set(key, { name, send, id, keep });
  run();
};
const wantInfo = (id, again) => want("PetInfo", "GetPetInfo", id, info, again);
const wantCommands = (id, again) => want("PetCommands", "GetPetCommands", id, commands, again);

const forget = () => {
  for (const map of [info, commands, failed, queue]) map.clear();
  changed();
};
ext.own(oc.onMessage("RoomReady", ext.guard(forget, "reading RoomReady")));
const fresh = (id, levelled) => {
  if (info.has(id)) wantInfo(id, true);
  if (levelled && commands.has(id)) wantCommands(id, true);
};
for (const [name, levelled] of [["PetExperience", false], ["PetStatusUpdate", false], ["PetLevelUpdate", true]]) {
  ext.own(oc.onMessage(name, ext.guard((parser) => fresh(parser.petId, levelled), `reading ${name}`)));
}

// One click says one command, and only to a pet that is in the room the button was shown for.
const command = (room, id, words) => {
  const pet = pets().find((each) => each.id === id);
  if (!pet || roomId() !== room || Date.now() - state.sent < REST) return false;
  state.sent = Date.now();
  ext.game.say(`${pet.name} ${words}`);
  ext.setTimeout(() => room === roomId() && wantInfo(id, true), 2000);
  return true;
};

ext.parts = { ...ext.parts, state, info, commands, failed, pets, wantInfo, wantCommands, command, forget };
