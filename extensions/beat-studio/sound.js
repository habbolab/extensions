const ext = oc.extension();
const { load, loaded, stepSeconds, hitsAt, wav } = ext.parts;

const TICK = 25;
const AHEAD = 0.12;
// A hidden page runs its timers once a second.
const AHEAD_HIDDEN = 1.5;
const FADE = 0.005;
const ROUNDS = 4;
const RATE = 44100;

let context = null;
let master = null;
let timer = null;
let next = 0;
let at = 0;
const queue = [];
const voices = new Set();

function audio() {
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.connect(context.destination);
  }
  if (context.state === "suspended") context.resume().catch(() => {});
  return context;
}
ext.own(() => context?.close());

function voice(target, out, buffer, when, gain, cut) {
  const source = target.createBufferSource();
  const level = target.createGain();
  source.buffer = buffer;
  level.gain.value = gain;
  source.connect(level).connect(out);
  source.start(when);
  if (cut !== null && cut < buffer.duration) {
    level.gain.setValueAtTime(gain, when + cut - FADE);
    level.gain.linearRampToValueAtTime(0, when + cut);
    source.stop(when + cut);
  }
  return source;
}
function sounding(buffer, when, gain, cut) {
  const source = voice(context, master, buffer, when, gain, cut);
  voices.add(source);
  source.onended = () => voices.delete(source);
}

const volume = (value) => audio() && (master.gain.value = value);

async function hit(sample, gain = 1) {
  audio();
  const buffer = loaded.get(sample) ?? (await load(sample, context));
  sounding(buffer, context.currentTime, gain, null);
}

// Loads what a pattern plays, so the first round misses nothing.
const ready = (pattern) => Promise.all(pattern.tracks.filter((track) => track.hits.length).map((track) => load(track.sample, audio())));

function start(current) {
  stop();
  audio();
  at = context.currentTime + 0.05;
  next = 0;
  const tick = () => {
    const pattern = current();
    if (!pattern) return stop();
    const until = context.currentTime + (document.hidden ? AHEAD_HIDDEN : AHEAD);
    at = Math.max(at, context.currentTime);
    while (at < until) {
      const step = next % pattern.steps;
      for (const { sample, level, cut } of hitsAt(pattern, step)) {
        const buffer = loaded.get(sample);
        if (buffer) sounding(buffer, at, level, cut);
        else load(sample, context).catch((error) => ext.fail(error, "loading a sound"));
      }
      queue.push({ step, at });
      at += stepSeconds(pattern);
      next++;
    }
  };
  tick();
  timer = ext.setInterval(tick, TICK);
}
function stop() {
  timer?.();
  timer = null;
  queue.length = 0;
  for (const source of voices) source.stop();
  voices.clear();
}
// The step that is heard now, or -1.
function step() {
  while (queue.length > 1 && queue[1].at <= context.currentTime) queue.shift();
  return timer && queue[0]?.at <= context.currentTime ? queue[0].step : -1;
}

// The pattern a few times in a row, with what still rings after the last one.
async function render(pattern, gain) {
  await ready(pattern);
  const long = stepSeconds(pattern);
  const events = Array.from({ length: pattern.steps * ROUNDS }, (_, index) => hitsAt(pattern, index % pattern.steps).map((each) => ({ ...each, when: index * long }))).flat();
  const length = Math.max(pattern.steps * ROUNDS * long, ...events.map(({ sample, when, cut }) => when + Math.min(cut ?? Infinity, loaded.get(sample).duration)));
  const offline = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
  const out = offline.createGain();
  out.gain.value = gain;
  out.connect(offline.destination);
  for (const { sample, level, when, cut } of events) voice(offline, out, loaded.get(sample), when, level, cut);
  const mixed = await offline.startRendering();
  return wav([mixed.getChannelData(0), mixed.getChannelData(1)], RATE);
}

ext.parts = { ...ext.parts, volume, hit, ready, start, stop, step, render, playing: () => Boolean(timer) };
