const ext = oc.extension();

// Every sound is made here from noise and tones, nothing is loaded.
const RAMP = 0.15;
let audio = null;
let noise = null;
let voices = {};

function context() {
  if (!audio) {
    audio = new AudioContext();
    noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let at = 0; at < samples.length; at++) samples[at] = Math.random() * 2 - 1;
  }
  resume();
  return audio;
}
const resume = () => audio?.state === "suspended" && !document.hidden && audio.resume().catch(() => {});

function shaped(type, frequency, q = 0.7) {
  const node = audio.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}
function chain(...nodes) {
  for (let at = 1; at < nodes.length; at++) nodes[at - 1].connect(nodes[at]);
  return nodes[0];
}
const volume = (value) => {
  const node = audio.createGain();
  node.gain.value = value;
  return node;
};
const panned = (pan) => {
  const node = audio.createStereoPanner();
  node.pan.value = pan;
  return node;
};
// A piece of the noise, from a place in it that is different each time.
function burst(out, at, length, type, frequency, loud, q) {
  const source = audio.createBufferSource();
  source.buffer = noise;
  const fade = volume(0);
  fade.gain.setValueAtTime(0.0001, at);
  fade.gain.exponentialRampToValueAtTime(loud, at + Math.min(0.01, length / 3));
  fade.gain.exponentialRampToValueAtTime(0.0001, at + length);
  chain(source, shaped(type, frequency, q), fade, out);
  source.start(at, Math.random() * 1.5);
  source.stop(at + length);
}
function blip(out, at, from, to, length, loud) {
  const tone = audio.createOscillator();
  tone.frequency.setValueAtTime(from, at);
  tone.frequency.exponentialRampToValueAtTime(to, at + length);
  const fade = volume(0);
  fade.gain.setValueAtTime(0.0001, at);
  fade.gain.exponentialRampToValueAtTime(loud, at + 0.01);
  fade.gain.exponentialRampToValueAtTime(0.0001, at + length);
  chain(tone, fade, out);
  tone.start(at);
  tone.stop(at + length);
}

// The sounds that go on: the noise through filters, and now and then something on top of it.
const VOICES = {
  rain: { layers: [["highpass", 1200, 0.5, 0.09], ["lowpass", 500, 0.5, 0.12]] },
  wind: { layers: [["bandpass", 420, 1.4, 0.3]], sway: { every: 9, depth: 220 } },
  fire: {
    layers: [["lowpass", 220, 0.7, 0.3]],
    extra: (out, at) => Math.random() < 0.6 && burst(out, at + Math.random() * 0.1, 0.008 + Math.random() * 0.03, "highpass", 1500 + Math.random() * 2500, 0.1 + Math.random() * 0.35),
  },
  water: {
    layers: [["bandpass", 1100, 0.9, 0.14]],
    extra: (out, at) => Math.random() < 0.45 && blip(out, at + Math.random() * 0.1, 500 + Math.random() * 700, 900 + Math.random() * 900, 0.05, 0.03),
  },
};

function start(kind) {
  const { layers, sway } = VOICES[kind];
  const out = volume(0);
  const side = panned(0);
  chain(out, side, audio.destination);
  const sources = [];
  for (const [type, frequency, q, loud] of layers) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const shape = shaped(type, frequency, q);
    chain(source, shape, volume(loud), out);
    source.start(0, Math.random() * 2);
    sources.push(source);
    if (!sway) continue;
    const slow = audio.createOscillator();
    slow.frequency.value = 1 / sway.every;
    chain(slow, volume(sway.depth), shape.frequency);
    slow.start();
    sources.push(slow);
  }
  return { out, side, sources };
}
function stop(key) {
  const voice = voices[key];
  if (!voice) return;
  delete voices[key];
  voice.out.gain.setTargetAtTime(0, audio.currentTime, RAMP);
  for (const source of voice.sources) source.stop(audio.currentTime + 1);
}
// Called every tick with how loud each kind has to be now. `key` keeps a second voice of a kind apart.
function hum(kind, loud, pan = 0, key = kind) {
  if (!loud) return stop(key);
  context();
  const voice = (voices[key] ??= start(kind));
  voice.out.gain.setTargetAtTime(loud, audio.currentTime, RAMP);
  voice.side.pan.setTargetAtTime(pan, audio.currentTime, RAMP);
  VOICES[kind].extra?.(voice.out, audio.currentTime);
}

function once(loud, pan) {
  context();
  const out = volume(loud);
  chain(out, panned(pan), audio.destination);
  return out;
}
function step(loud, pan) {
  const out = once(loud, pan);
  const at = audio.currentTime;
  burst(out, at, 0.06, "lowpass", 500 + Math.random() * 350, 0.7);
  burst(out, at, 0.02, "bandpass", 1800 + Math.random() * 600, 0.18, 2);
}
function thunder(loud) {
  const out = once(loud, Math.random() - 0.5);
  const at = audio.currentTime + 0.6 + Math.random();
  burst(out, at, 2.8, "lowpass", 160, 0.9);
  burst(out, at + 0.15, 1.2, "lowpass", 400, 0.35);
}

const hush = () => Object.keys(voices).forEach(stop);
ext.listen(window, "pointerdown", resume);
ext.listen(window, "keydown", resume);
ext.listen(document, "visibilitychange", () => audio && (document.hidden ? audio.suspend().catch(() => {}) : resume()));
ext.own(() => {
  audio?.close();
  audio = null;
  voices = {};
});

ext.parts = { ...ext.parts, hum, step, thunder, hush };
