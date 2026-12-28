const ext = oc.extension();
const { nameOf } = ext.parts;

const STEP = 20;
// The kinds of sound the client plays. test: a sound of the client that lets you hear the level.
const KINDS = {
  music: { title: "Room music", from: "Jukebox and sound machine" },
  preview: { title: "Song previews", from: "Play list and catalog" },
  furni: { title: "Sound furni", from: "Sound blocks and such" },
  sample: { title: "Samples of the room", from: "Played by wired" },
  clock: { title: "Cuckoo clocks", from: "Furni", test: "FURNITURE_cuckoo_clock" },
  messages: { title: "Messages", from: "Friends", test: "HBST_message_received" },
  money: { title: "Credits and duckets", from: "Buying and balance", test: "HBST_purchase" },
  respect: { title: "Respect", from: "Given to you", test: "HBST_respect" },
  camera: { title: "Camera", from: "Photos", test: "CAMERA_shutter" },
  games: { title: "Games", from: "Snow Storm", test: "HBSTG_snowwar_throw" },
  help: { title: "Help", from: "Guides and calls for help", test: "HBST_guide_request" },
};
const kindOfSound = (id) => {
  const name = String(id);
  if (/^HBST_message/.test(name)) return "messages";
  if (/^HBST_(purchase|pixels)/.test(name)) return "money";
  if (name === "HBST_respect") return "respect";
  if (name === "CAMERA_shutter") return "camera";
  if (/^HBSTG_/.test(name)) return "games";
  if (/^HBST_(guide|call)/.test(name)) return "help";
  return /^FURNITURE_cuckoo/.test(name) ? "clock" : null;
};

// Volumes from 0 to 100 and what is muted, by key such as "kind music", "furni sound_block" or "song 12".
const levels = ext.state({ volumes: ext.storage.get("volumes", {}), muted: ext.storage.get("muted", {}), all: ext.storage.get("all", false) });
const volumeOf = (key) => levels.volumes[key] ?? 100;
const isMuted = (key) => Boolean(levels.muted[key]);
const levelOf = (...keys) => (levels.all ? 0 : keys.reduce((level, key) => level * (isMuted(key) ? 0 : volumeOf(key) / 100), 1));

function save(changes) {
  Object.assign(levels, changes);
  for (const [key, value] of Object.entries(changes)) ext.storage.set(key, value);
  apply();
}
const without = (all, key) => Object.fromEntries(Object.entries(all).filter(([each]) => each !== key));
const setVolume = (key, volume) => {
  const wanted = Math.max(0, Math.min(100, volume));
  save({ volumes: wanted === 100 ? without(levels.volumes, key) : { ...levels.volumes, [key]: wanted }, muted: without(levels.muted, key) });
};
const toggle = (key) => save({ muted: isMuted(key) ? without(levels.muted, key) : { ...levels.muted, [key]: true } });
const muteAll = () => save({ all: !levels.all });
const reset = () => save({ volumes: {}, muted: {}, all: false });
const stateOf = (key) => (isMuted(key) ? "Muted" : `${volumeOf(key)}%`);

const manager = () => ext.game.engine?.catalog?._soundManager ?? null;
const furniName = (objectId) => {
  const item = ext.game.room?.furni.find(({ id }) => id === objectId);
  return item ? nameOf(item.typeId) : "";
};
const kindOfSong = (priority) => (priority > 0 ? "preview" : "music");

// Songs that were played, newest first, to set each on its own.
const songs = ext.list("songs", { persist: true, max: 60 });
function note(controller) {
  const entry = controller.getSongDataEntry(controller._playingSongId);
  if (!entry || songs.find(({ id }) => id === entry.id)) return;
  songs.push({ id: entry.id, name: entry.name, creator: entry.creator });
}
function setSong(controller, sound) {
  const id = controller._playingSongId;
  const playing = controller.getSongDataEntry(id)?.soundObject;
  if (playing) playing.volume = (sound.traxVolume ?? 1) * levelOf(`kind ${kindOfSong(controller._playingPriority)}`, `song ${id}`);
}
const factorOf = (objectId) => levelOf("kind furni", `furni ${furniName(objectId)}`);

// The furni of this room that the client has a sound for.
function soundFurni() {
  const ids = manager()?._furniSamplePlaybackManager?._sampleIdByObject.getKeys() ?? [];
  return [...new Set(ids.map(furniName).filter(Boolean))];
}

// What is playing now follows a change at once.
function apply() {
  const sound = manager();
  const controller = sound?.musicController;
  if (controller) setSong(controller, sound);
  const furni = sound?._furniSamplePlaybackManager;
  for (const id of furni?._loadedSamples.getKeys() ?? []) furni._loadedSamples.getValue(id).volume = furni._volume * factorOf(id);
}

// Registered first, so it runs after the client's own methods are back: everything sounds as it did.
ext.own(() => {
  const sound = manager();
  const controller = sound?.musicController;
  const playing = controller?.getSongDataEntry(controller._playingSongId)?.soundObject;
  if (playing) playing.volume = sound.traxVolume;
  const furni = sound?._furniSamplePlaybackManager;
  for (const each of furni?._loadedSamples.getValues() ?? []) each.volume = furni._volume;
});

ext.wrap("HabboMusicController", "playSongObject", function (next, ...args) {
  const played = next(...args);
  note(this);
  setSong(this, this._soundManager);
  return played;
});
ext.wrap("HabboMusicController", "updateVolume", function (next, ...args) {
  next(...args);
  setSong(this, this._soundManager);
});
// The client takes its interface volume at the moment a sound starts.
function quieter(sound, id, next, args, silent) {
  const kind = kindOfSound(id);
  const level = levelOf(...(kind ? [`kind ${kind}`] : []));
  if (!level) return silent;
  const real = sound._genericVolume;
  sound._genericVolume = real * level;
  try {
    return next(...args);
  } finally {
    sound._genericVolume = real;
  }
}
for (const method of ["playSound", "playSoundAtPitch"])
  ext.wrap("HabboSoundManagerFlash10", method, function (next, id, ...rest) {
    return quieter(this, id, next, [id, ...rest], null);
  });
ext.wrap("FurniSamplePlaybackManager", "playSample", function (next, objectId) {
  const sample = this._loadedSamples.getValue(objectId);
  if (!sample) return next(objectId);
  const level = factorOf(objectId);
  sample.volume = this._volume * level;
  if (level) return next(objectId);
  sample.stop();
});
ext.wrap("TraxSamplePlaybackManager", "playSample", function (next, ...args) {
  const level = levelOf("kind sample");
  if (!level) return null;
  const real = this._volume;
  this._volume = real * level;
  try {
    return next(...args);
  } finally {
    this._volume = real;
  }
});

const test = (kind) => manager()?.playSound(KINDS[kind].test);
apply();

ext.parts = { ...ext.parts, KINDS, STEP, kindOfSound, levels, levelOf, volumeOf, isMuted, stateOf, setVolume, toggle, muteAll, reset, songs, soundFurni, test };
