const ext = oc.extension();

// Voices of macOS that are there for fun: never handed out by themselves.
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/;
const PITCHES = [0.85, 0.95, 1, 1.05, 1.15, 1.3];
const LONGEST = 200;

const synth = () => globalThis.speechSynthesis;
// Only voices of this computer: the others send the text away to be read.
const localVoices = () => synth()?.getVoices().filter((voice) => voice.localService) ?? [];
const languageOf = (voice) => voice.lang.slice(0, 2).toLowerCase();
function voicesIn(language) {
  const all = localVoices();
  const found = all.filter((voice) => languageOf(voice) === language);
  return found.length ? found : all;
}
const hashOf = (text) => [...String(text).toLowerCase()].reduce((hash, letter) => (Math.imul(hash, 31) + letter.codePointAt(0)) >>> 0, 7);

// The voice and pitch of somebody: what was chosen for them, or else the same every time by their name.
function voiceFor(name, chosen, language) {
  const voices = voicesIn(language);
  const usual = voices.filter((voice) => !NOVELTY.test(voice.name));
  const from = usual.length ? usual : voices;
  const hash = hashOf(name);
  return {
    voice: localVoices().find((voice) => voice.voiceURI === chosen?.voice) ?? from[hash % from.length] ?? null,
    pitch: chosen?.pitch || PITCHES[(hash >>> 8) % PITCHES.length],
  };
}

const tidy = (text) =>
  String(text)
    .replace(/(https?:\/\/|www\.)\S+/gi, "a link")
    .replace(/(.)\1{3,}/gu, "$1$1$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LONGEST);

// One line at a time. When more wait than the limit, the oldest are dropped.
function speaker({ limit, rate, volume, changed }) {
  const waiting = [];
  let current = null;
  let watchdog = null;
  let skipped = 0;
  const done = (line) => {
    if (current !== line) return;
    watchdog?.();
    current = null;
    next();
  };
  function next() {
    if (current || !waiting.length) return changed();
    const line = waiting.shift();
    const utterance = new SpeechSynthesisUtterance(line.text);
    Object.assign(utterance, { voice: line.voice, lang: line.voice?.lang ?? "", pitch: line.pitch, rate: rate(), volume: volume() });
    utterance.onend = utterance.onerror = ext.guard(() => done(line), "after a line");
    // The browser forgets an utterance nothing holds, and then never says it ended.
    current = Object.assign(line, { utterance });
    watchdog = ext.setTimeout(() => {
      synth().cancel();
      done(line);
    }, 5000 + (line.text.length * 200) / rate());
    synth().speak(utterance);
    changed();
  }
  return {
    say(line) {
      if (!synth() || !line.text || !line.voice) return;
      waiting.push(line);
      for (; waiting.length > limit(); skipped++) waiting.shift();
      next();
    },
    stop() {
      waiting.length = 0;
      skipped = 0;
      watchdog?.();
      const busy = current;
      current = null;
      if (busy) synth().cancel();
      changed();
    },
    state: () => ({ speaking: current?.text ?? "", waiting: waiting.length, skipped }),
  };
}

ext.parts = { ...ext.parts, synth, localVoices, voicesIn, languageOf, voiceFor, tidy, speaker };
