const ext = oc.extension();
const { tapper } = ext.parts;

// Where the beat comes from. The hotel's trax songs run at two beats a second.
const TRAX_BEATS = 2;
const SOURCES = [["auto", "Follow what plays"], ["machine", "Sound machine"], ["studio", "Beat studio"], ["tap", "Tap tempo"]];
const tapped = tapper();

// The client keeps its sound manager with the view of the room.
let desktop = null;
ext.wrap("RoomDesktop", "update", function (next, ...args) {
  desktop = this;
  return next(...args);
});

// A song of a sound machine or jukebox that is heard now.
function machine() {
  const music = desktop?.soundManager?.musicController;
  if (!music) return null;
  for (let priority = 0; priority < 4; priority++) {
    const id = music.getSongIdPlayingAtPriority(priority);
    const song = id >= 0 ? music.getSongDataEntry(id)?.soundObject : null;
    if (song && !song.finished) return { beat: `${id} ${Math.floor(song.position * TRAX_BEATS)}`, from: "Sound machine" };
  }
  return null;
}
// Looked up, not asked with oc.extension(id): that makes an empty one, then listed as running, while it is off.
function studio() {
  const parts = oc.sdk.contexts.get("beat-studio")?.parts;
  if (!parts?.playing?.()) return null;
  const step = parts.step();
  return { beat: step < 0 ? null : Math.floor(step / 4), from: "Beat studio" };
}
const tap = (now) => ({ beat: tapped.beat(now), from: `Tempo ${tapped.bpm}` });

// { beat, from }, or null when what was chosen is silent.
function heard(source, now) {
  if (source === "machine") return machine();
  if (source === "studio") return studio();
  if (source === "tap") return tap(now);
  return studio() ?? machine() ?? tap(now);
}

ext.parts = { ...ext.parts, SOURCES, heard, tapped };
