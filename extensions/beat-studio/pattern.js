const ext = oc.extension();

const TRACKS = 8;
const TEMPO = [60, 220];
const WHOLE = 0;
const NEXT = -1;
const LENGTHS = [[WHOLE, "Whole"], [NEXT, "To next hit"], [1, "1 step"], [2, "2 steps"], [4, "4 steps"], [8, "8 steps"]];

const newPattern = () => ({
  tempo: 120,
  steps: 16,
  tracks: Array.from({ length: TRACKS }, (_, at) => ({ sample: at + 1, level: 1, length: WHOLE, muted: false, hits: [] })),
});
const stepSeconds = (pattern) => 60 / pattern.tempo / 4;
const hitCount = (pattern) => pattern.tracks.reduce((sum, track) => sum + track.hits.filter((step) => step < pattern.steps).length, 0);

// How long a hit sounds before its track cuts it off, or nothing when it plays to its end.
function cutOf(pattern, track, step) {
  if (track.length === WHOLE) return null;
  if (track.length !== NEXT) return track.length * stepSeconds(pattern);
  const away = track.hits.filter((hit) => hit < pattern.steps).map((hit) => (hit - step + pattern.steps) % pattern.steps || pattern.steps);
  return Math.min(pattern.steps, ...away) * stepSeconds(pattern);
}
const hitsAt = (pattern, step) =>
  pattern.tracks.filter((track) => !track.muted && track.hits.includes(step)).map((track) => ({ sample: track.sample, level: track.level, cut: cutOf(pattern, track, step) }));

// 16 bit stereo. Sounds on top of each other can pass full scale, then all of it is turned down.
function wav(channels, rate) {
  const frames = channels[0].length;
  const view = new DataView(new ArrayBuffer(44 + frames * channels.length * 2));
  const word = (at, text) => [...text].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
  const block = channels.length * 2;
  word(0, "RIFF");
  view.setUint32(4, view.byteLength - 8, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * block, true);
  view.setUint16(32, block, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, frames * block, true);
  let peak = 1;
  for (const channel of channels) for (const value of channel) peak = Math.max(peak, Math.abs(value));
  let at = 44;
  for (let frame = 0; frame < frames; frame++) {
    for (const channel of channels) {
      view.setInt16(at, Math.round((channel[frame] / peak) * 32767), true);
      at += 2;
    }
  }
  return new Uint8Array(view.buffer);
}

ext.parts = { ...ext.parts, TRACKS, TEMPO, LENGTHS, newPattern, stepSeconds, hitCount, cutOf, hitsAt, wav };
