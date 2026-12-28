const ext = oc.extension();

// The least time between two changes of colour, in ms: well under three a second, whatever the music does.
const CALM = 400;
const FADE = 350;
const TEMPO = [40, 240];
const FORGET = 2000;

// Counts the changes the lights make. `beat` is anything that is another value on every beat.
function pulse() {
  let seen = null;
  let changed = -Infinity;
  let count = 0;
  return (beat, now) => {
    if (beat !== null && beat !== seen && now - changed >= CALM) {
      seen = beat;
      changed = now;
      count++;
    }
    // How far the change to this colour has come, 0 to 1.
    return { count, fade: Math.min(1, (now - changed) / FADE) };
  };
}

// A tempo tapped by hand: the beats a minute, and the moment of a beat.
function tapper(start = 100) {
  let taps = [];
  const tempo = { bpm: start, at: 0 };
  tempo.tap = (now) => {
    if (taps.length && now - taps.at(-1) > FORGET) taps = [];
    taps = [...taps, now].slice(-8);
    tempo.at = now;
    if (taps.length > 1) tempo.bpm = Math.round(Math.max(TEMPO[0], Math.min(TEMPO[1], (60_000 * (taps.length - 1)) / (now - taps[0]))));
  };
  tempo.beat = (now) => Math.floor((now - tempo.at) / (60_000 / tempo.bpm));
  return tempo;
}

const mix = (a, b, share) => [16, 8, 0].reduce((out, at) => out | (Math.round(((a >> at) & 255) * (1 - share) + ((b >> at) & 255) * share) << at), 0);

ext.parts = { ...ext.parts, CALM, pulse, tapper, mix };
