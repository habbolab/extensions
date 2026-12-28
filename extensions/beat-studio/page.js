const ext = oc.extension();
const { xml, View, cut, PACKS, PER_PACK, sampleId, placeOf, furniOf, packName, sampleName, load, TRACKS, TEMPO, LENGTHS, newPattern, hitCount, volume, hit, ready, start, stop, step, render, playing, PAD_KEYS, listenKeys, midiPads } = ext.parts;
const { INK, CARD, node, background, container, label, action, field, well, heading, menu, checkbox, about } = xml;

const STEPS = [16, 32];
const LEVELS = [[1.25, "125%"], [1, "100%"], [0.75, "75%"], [0.5, "50%"], [0.25, "25%"]];
const VOLUMES = [[1, "100%"], [0.8, "80%"], [0.6, "60%"], [0.4, "40%"], [0.2, "20%"]];
// Off, off on every other beat, on, under the playhead, on under the playhead.
const CELL = [0xffffffff, 0xffeeeee6, 0xff3f9b4c, 0xffa1a19b, 0xffc27c0e];
const PICKED = "ff61c7ec";
const LOADING = "Loading sounds";

const state = ext.state(
  { pattern: newPattern(), saved: {}, current: "", name: "", pack: 1, volume: 0.8, keys: false, midi: false, track: 0, pad: 1, status: "", midiStatus: "" },
  { persist: true, keys: ["pattern", "saved", "current", "name", "pack", "volume", "keys", "midi"] },
);
const picture = { pack: 0, bitmap: null, shown: null, frame: null };

const change = (run) => {
  const pattern = structuredClone(state.pattern);
  run(pattern, pattern.tracks[state.track]);
  state.pattern = pattern;
};
const toggle = (track, at) =>
  change((pattern) => {
    const { hits } = pattern.tracks[track];
    pattern.tracks[track].hits = hits.includes(at) ? hits.filter((each) => each !== at) : [...hits, at];
    state.track = track;
  });
// A click elsewhere in the window ends typing, or the keys would stay in the field.
const leave = () => ["name", "tempo"].forEach((name) => view.find(name)?.focused && view.find(name).unfocus());
const failed = (error) => {
  state.status = "A sound was not reached";
  ext.fail(error, "loading a sound");
};
function pad(number, gain = 1) {
  state.pad = number;
  hit(sampleId(state.pack, number), gain).then(() => (state.status = ""), failed);
}

async function play() {
  if (playing()) {
    stop();
    return view.render();
  }
  if (state.status === LOADING) return;
  volume(state.volume);
  state.status = LOADING;
  try {
    await ready(state.pattern);
  } catch (error) {
    return failed(error);
  }
  state.status = "";
  if (!ext.active) return;
  // It goes on only while the window is open.
  start(() => view.isOpen && state.pattern);
  view.render();
  follow();
}
let shown = -1;
function follow() {
  if (!ext.active) return;
  const now = playing() ? step() : -1;
  if (now !== shown) {
    shown = now;
    paint();
  }
  if (playing()) requestAnimationFrame(follow);
  else view.render();
}

const dirty = () => hitCount(state.pattern) > 0 && JSON.stringify(state.saved[state.current] ?? null) !== JSON.stringify(state.pattern);
const setName = (name) => {
  state.name = name;
  view.setText("name", name);
  view.show("name_hint", !name);
};
async function open(name) {
  if (dirty() && !(await ext.ui.confirm("The pattern you have now is not saved. Open the other one?", { title: "Beat studio" }))) return view.render();
  Object.assign(state, { pattern: structuredClone(state.saved[name] ?? newPattern()), current: name });
  setName(name);
}
function save() {
  let name = state.name.trim().slice(0, 30);
  for (let number = 1; !name; number++) if (!state.saved[`Beat ${number}`]) name = `Beat ${number}`;
  state.saved = { ...state.saved, [name]: structuredClone(state.pattern) };
  state.current = name;
  setName(name);
  leave();
  ext.ui.toast(`Saved as ${name}`, { title: "Beat studio" });
}
async function drop() {
  const saved = state.saved[state.current];
  const question = saved ? `Delete the pattern ${state.current}?` : `Clear all ${hitCount(state.pattern)} hits?`;
  if (!(await ext.ui.confirm(question, { title: "Beat studio" }))) return;
  if (!saved) return change((pattern) => pattern.tracks.forEach((track) => (track.hits = [])));
  const { [state.current]: _, ...rest } = state.saved;
  Object.assign(state, { saved: rest, current: "", pattern: newPattern() });
  setName("");
}
// The launcher cannot save files.
const SAVES = !globalThis.openclientLaunch;
async function download() {
  if (!hitCount(state.pattern)) return ext.ui.toast("The pattern is empty", { title: "Beat studio" });
  state.status = "Making the file";
  try {
    const bytes = await render(state.pattern, state.volume);
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([bytes], { type: "audio/wav" })), download: `${state.name.trim() || "beat"}.wav`.replace(/[\\/:*?"<>|]/g, "-") });
    link.click();
    ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    state.status = "";
  } catch (error) {
    failed(error);
  }
}

// The furni of the sound set, as the client draws it.
function drawPack(view, pack) {
  const furni = furniOf(pack);
  if (furni && picture.pack !== pack) {
    Object.assign(picture, { pack, bitmap: null });
    const keep = (bitmap) => bitmap && picture.pack === pack && ((picture.bitmap = bitmap), view.render());
    const found = ext.game.engine.getFurnitureImage(furni.id, new (oc.class("Vector3d"))(90), 64, { imageReady: (_, bitmap) => keep(bitmap), imageFailed: () => {} });
    keep(found?.data);
  }
  const frame = view.find("beat_picture");
  frame.visible = Boolean(picture.bitmap);
  if (!picture.bitmap || (picture.frame === frame && picture.shown === picture.bitmap)) return;
  // The client throws a picture away with its window, or when another takes its place.
  frame.bitmap = picture.bitmap.clone();
  Object.assign(picture, { frame, shown: picture.bitmap });
}

// Below this height the card makes way for the grid.
const LOW = 450;
let parts;
const cellName = (track, at) => `cell_${track}_${at}`;
const pressable = (x, y, w, h, name, fill, inside = "") => node("region", { x, y, width: w, height: h, params: 17, style: 0, name, treshold: 0 }, background(0, 0, w, h, fill, `${name}_fill`) + inside);

const page = {
  xml: (w, h) => {
    const low = h < LOW;
    const narrow = w < 660;
    const row = low ? 20 : 22;
    const names = narrow ? 118 : 160;
    const top = low ? 34 : CARD + 8;
    const menus = low ? top : top + 18;
    const grid = menus + 30;
    const tools = grid + TRACKS * row + 16;
    const pads = tools + (low ? 30 : 40);
    parts = { low, narrow, row, names, cells: w - names - 14 };
    const title = (x, width, caption) => (low ? "" : heading(x, top, caption).replace('width="240"', `width="${width}"`));
    const [list, name, gone, tempo, steps] = narrow ? [112, 118, 56, 56, 56] : [160, 140, 72, 64, 72];
    let x = 0;
    const next = (width) => (x += width + 8) - width - 8;
    const [listAt, nameAt, goneAt, tempoAt, stepsAt, volumeAt] = [list, name, gone, tempo, steps, 0].map(next);
    const rows = Array.from({ length: TRACKS }, (_, track) =>
      pressable(2, 4 + track * row, names, row - 2, `track_${track}`, PICKED, label(4, low ? 0 : 1, names - 8, 17, "", `track_${track}_text`, { tint: INK.text })) +
      Array.from({ length: STEPS.at(-1) }, (_, at) => pressable(names + 8 + at * 8, 4 + track * row, 7, row - 2, cellName(track, at), "ffffffff")).join("")).join("");
    const [length, level, mute, use, clear, keys] = narrow ? [96, 66, 56, 72, 52, 56] : [112, 80, 64, 92, 76, 64];
    let y = 0;
    const tool = (width, gap = 8) => (y += width + gap) - width - gap;
    const set = narrow ? 134 : 160;
    const padWidth = Math.floor((w - set - 8 - (PER_PACK - 1) * 4) / PER_PACK);
    return (low ? action(0, 0, 90, "play", "Play", "green", 26) + action(98, 0, 80, "save", "Save", "", 26) + (SAVES ? action(186, 0, 100, "export", "Export WAV", "", 26) : "") + label(296, 5, w - 296, 17, "", "low_status", { tint: INK.grey }) : about(0, 0, w, "beat")) +
      title(listAt, list, "Pattern") + menu(listAt, menus, list, "saved") +
      title(nameAt + 2, name, "Name") + field(nameAt, menus, name, "name", "Name") +
      action(goneAt, menus - 1, gone, "drop", "Clear", "", 26) +
      title(tempoAt + 2, tempo, "Tempo") + field(tempoAt, menus, tempo, "tempo", "") +
      title(stepsAt + 2, steps, "Steps") + menu(stepsAt, menus, steps, "steps") +
      title(volumeAt + 2, w - volumeAt, "Volume") + menu(volumeAt, menus, Math.min(90, w - volumeAt), "volume") +
      well(0, grid, w, TRACKS * row + 10, "grid_well", rows) +
      menu(tool(length), tools, length, "length") + menu(tool(level), tools, level, "level") + checkbox(tool(mute), tools + 1, mute, "mute", "Mute") +
      action(tool(use), tools - 1, use, "use", "Use pad", "", 26) + action(tool(clear), tools - 1, clear, "clear", "Clear", "", 26) +
      checkbox(w - keys - keys, tools + 1, keys, "keys", "Keys") + checkbox(w - keys, tools + 1, keys, "midi", "MIDI") +
      menu(0, pads + 2, set, "pack") +
      Array.from({ length: PER_PACK }, (_, at) => action(set + 8 + at * (padWidth + 4), pads, padWidth, `pad_${at + 1}`, String(at + 1), "", 30)).join("");
  },
  setUp(view) {
    const ref = (key, run = (value) => (state[key] = value)) => ({ get: () => state[key], set: run });
    const ofTrack = (key) => ({ get: () => state.pattern.tracks[state.track][key], set: (value) => change((_, track) => (track[key] = value)) });
    view.menu("saved", () => [["", "New pattern"], ...Object.keys(state.saved).sort().map((name) => [name, cut(name, 120)])], ref("current", open));
    view.menu("steps", STEPS.map((count) => [count, String(count)]), { get: () => state.pattern.steps, set: (value) => change((pattern) => (pattern.steps = value)) });
    view.menu("volume", VOLUMES, ref("volume", (value) => volume((state.volume = value))));
    view.menu("length", LENGTHS, ofTrack("length"));
    view.menu("level", LEVELS, ofTrack("level"));
    view.menu("pack", () => PACKS.map((pack) => [pack, cut(packName(pack), parts.narrow ? 100 : 130)]).sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true })), ref("pack"));
    view.box("mute", ofTrack("muted"));
    view.box("keys", ref("keys"));
    view.box("midi", ref("midi", (on) => midi((state.midi = on))));
    view.typed("name", (name) => (state.name = name));
    view.onChange("tempo", () => {
      const tempo = Number(view.valueOf("tempo"));
      if (tempo >= TEMPO[0] && tempo <= TEMPO[1] && tempo !== state.pattern.tempo) change((pattern) => (pattern.tempo = Math.round(tempo)));
    });
    view.setText("name", state.name);
    view.show("name_hint", !state.name);
    view.setText("tempo", String(state.pattern.tempo));
    view.onClick("drop", drop);
    view.onClick("use", () => change((_, track) => (track.sample = sampleId(state.pack, state.pad))));
    view.onClick("clear", () => change((_, track) => (track.hits = [])));
    for (let number = 1; number <= PER_PACK; number++) view.onClick(`pad_${number}`, () => (leave(), pad(number)));
    for (let track = 0; track < TRACKS; track++) {
      view.onClick(`track_${track}`, () => {
        state.track = track;
        const [pack, number] = placeOf(state.pattern.tracks[track].sample);
        Object.assign(state, { pack, pad: number });
        pad(number);
      });
      for (let at = 0; at < STEPS.at(-1); at++) view.onClick(cellName(track, at), () => (leave(), toggle(track, at)));
    }
    if (parts.low) {
      view.onClick("play", play);
      view.onClick("save", save);
      if (SAVES) view.onClick("export", download);
    }
  },
  draw(view) {
    const { pattern, track } = state;
    const { low, cells } = parts;
    const status = state.status || (playing() ? "Playing" : "Stopped");
    if (low) {
      view.write("play", playing() ? "Stop" : "Play");
      view.write("low_status", state.midiStatus || status, view.w - 300);
    } else {
      view.card("beat", {
        title: state.current || "New pattern",
        from: `${pattern.tempo} BPM, ${pattern.steps} steps, ${hitCount(pattern)} hits`,
        status,
        tone: state.status ? INK.amber : playing() ? INK.green : INK.grey,
        counts: `Track ${track + 1}: ${sampleName(pattern.tracks[track].sample)}`,
        line: state.midiStatus,
        buttons: [[playing() ? "Stop" : "Play", play], ["Save", save], ...(SAVES ? [["Export WAV", download]] : [])],
      });
      drawPack(view, state.pack);
    }
    view.write("drop", state.saved[state.current] ? "Delete" : "Clear");
    for (let number = 1; number <= PER_PACK; number++) view.write(`pad_${number}`, state.keys ? `${number} ${PAD_KEYS[number - 1].slice(3)}` : String(number));
    const width = cells / pattern.steps;
    pattern.tracks.forEach((each, at) => {
      // The number of the sound stays when the name of its set has to be cut.
      const [pack, number] = placeOf(each.sample);
      view.write(`track_${at}_text`, `${cut(packName(pack), parts.names - 34)} #${number}`);
      view.tint(`track_${at}_text`, at === track ? (each.muted ? INK.small : "ffffff") : each.muted ? INK.soft : INK.text);
      view.show(`track_${at}_fill`, at === track);
      for (let index = 0; index < STEPS.at(-1); index++) {
        const cell = view.find(cellName(at, index));
        cell.visible = index < pattern.steps;
        if (!cell.visible) continue;
        // A wider gap before every beat.
        const x = parts.names + 8 + Math.round(index * width) + (index % 4 ? 0 : 1);
        const wide = Math.round((index + 1) * width) - Math.round(index * width) - (index % 4 ? 2 : 3);
        if (cell.x !== x || cell.width !== wide) {
          Object.assign(cell, { x, width: wide });
          view.find(`${cellName(at, index)}_fill`).width = wide;
        }
      }
    });
    if (!view.find("tempo").focused && view.valueOf("tempo") !== String(pattern.tempo)) view.setText("tempo", String(pattern.tempo));
    paint();
  },
};
const fill = (name, color) => {
  const part = view.find(name);
  if (part.color !== color) part.color = color;
};
function paint() {
  if (!view.isOpen) return;
  state.pattern.tracks.forEach((track, at) => {
    for (let index = 0; index < state.pattern.steps; index++) {
      const on = track.hits.includes(index);
      const now = index === shown;
      fill(`${cellName(at, index)}_fill`, CELL[now ? (on ? 4 : 3) : on ? 2 : Math.floor(index / 4) % 2]);
    }
  });
}

const view = new View({
  id: "beat-studio",
  title: "Beat studio",
  command: ":beats",
  pages: { beat: page },
  head: () => ["Beat studio", `${Object.keys(state.saved).length} saved`],
  watch: [state],
  onOpen: () => volume(state.volume),
});
const midi = midiPads({ pad: (number, gain) => view.isOpen && pad(number, gain), state: (text) => (state.midiStatus = text) });
if (state.midi) midi(true);
const typing = () => ["name", "tempo"].some((name) => view.find(name)?.focused);
listenKeys({ on: () => state.keys && view.isOpen && !typing(), pad, play });
ext.parts = { ...ext.parts, state, view, pad, play, load };
