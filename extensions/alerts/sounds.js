const ext = oc.extension();

// The built-in sounds, each a few notes: [wave, frequency, end frequency, start, length] in Hz and seconds.
const BUILT_IN = {
  chime: ["Chime", [["sine", 880, 880, 0, 0.35], ["sine", 1318, 1318, 0.12, 0.5]]],
  bell: ["Bell", [["triangle", 660, 660, 0, 0.9], ["sine", 1760, 1760, 0, 0.4]]],
  ping: ["Ping", [["sine", 1568, 1568, 0, 0.25]]],
  bubble: ["Bubble", [["sine", 320, 920, 0, 0.14], ["sine", 420, 1200, 0.11, 0.14]]],
  coin: ["Coin", [["square", 988, 988, 0, 0.08], ["square", 1319, 1319, 0.08, 0.3]]],
  knock: ["Knock", [["triangle", 190, 70, 0, 0.12], ["triangle", 190, 70, 0.18, 0.12]]],
};
const MAX_BYTES = 200 * 1024;
const LOUDEST = 0.3;
const AGAIN = 1000;

let audio = null;
const played = new Map();
const context = () => {
  audio ??= new AudioContext();
  if (audio.state === "suspended") audio.resume().catch(() => {});
  return audio;
};
ext.own(() => audio?.close());

const output = (volume) => {
  const gain = context().createGain();
  gain.gain.value = volume;
  gain.connect(audio.destination);
  return gain;
};
function notes(list, volume) {
  const out = output(volume * LOUDEST);
  for (const [wave, from, to, start, length] of list) {
    const at = audio.currentTime + start;
    const tone = audio.createOscillator();
    const fade = audio.createGain();
    tone.type = wave;
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + length);
    fade.gain.setValueAtTime(0.0001, at);
    fade.gain.exponentialRampToValueAtTime(1, at + 0.01);
    fade.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(fade).connect(out);
    tone.start(at);
    tone.stop(at + length);
  }
}

const fileKey = (event) => `file ${event}`;
const fileOf = (event) => ext.storage.get(fileKey(event), null);
const decode = (data) => context().decodeAudioData(Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), (letter) => letter.charCodeAt(0)).buffer);
async function playFile(data, volume) {
  const source = context().createBufferSource();
  source.buffer = await decode(data);
  source.connect(output(volume));
  source.start();
}
const dataOf = (file) =>
  new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result);
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(file);
  });
// Keeps a sound of your own for an event. Gives what is wrong with it, or nothing.
async function keepFile(event, file) {
  if (file.size > MAX_BYTES) return `That file is over ${MAX_BYTES / 1024} KB`;
  const data = await dataOf(file);
  try {
    await decode(data);
  } catch {
    return "That file is not a sound";
  }
  const kept = { name: file.name, size: file.size, data };
  ext.storage.set(fileKey(event), kept);
  // The storage of the browser says nothing when it is full.
  return fileOf(event)?.data === data ? "" : "Your browser has no room for it";
}
const dropFile = (event) => ext.storage.remove(fileKey(event));

// `sound` is a built-in one, "own" for the file of this event, or "" for silence.
function play(event, sound, volume) {
  const list = BUILT_IN[sound]?.[1];
  if (list) return notes(list, volume);
  const data = sound === "own" && fileOf(event)?.data;
  if (data) playFile(data, volume).catch((error) => ext.fail(error, "playing a sound"));
}
// Ten lines that name you at once are one sound.
function ring(event, sound, volume, now = Date.now()) {
  if (now - (played.get(event) ?? 0) < AGAIN) return;
  played.set(event, now);
  play(event, sound, volume);
}

const SOUNDS = Object.entries(BUILT_IN).map(([id, [name]]) => [id, name]);
ext.parts = { ...ext.parts, SOUNDS, play, ring, fileOf, keepFile, dropFile };
