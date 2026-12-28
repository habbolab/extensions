const ext = oc.extension();
const { xml, View, KINDS, SKIES, VOLUMES, kept, now, hum, step } = ext.parts;
const { about, heading, menu, table, CARD } = xml;

const state = ext.state({ kind: "steps" });
const percent = (volume) => (volume ? `${volume * 100}%` : "Off");
const nameOf = (kind) => KINDS.find(([id]) => id === kind)[1];
const near = (kind) => {
  if (kept.muted || !kept[kind]) return "";
  if (kind === "sky") return now.sky;
  if (!now[kind]) return "";
  return kind === "steps" ? `${now[kind]} walking` : `${now[kind]} in the room`;
};
const volumeRef = {
  get: () => kept[state.kind],
  set: (value) => {
    kept[state.kind] = value;
    test();
  },
};
const sourceRef = { get: () => kept.source, set: (value) => (kept.source = value) };

// A moment of the chosen kind in the middle of the room.
let testing = null;
function test() {
  const volume = kept.muted ? 0 : kept[state.kind];
  if (!volume) return;
  if (state.kind === "steps") return [0, 270, 540].forEach((later) => ext.setTimeout(() => step(volume * 0.8, 0), later));
  const voice = state.kind === "sky" ? (kept.source === "wind" ? "wind" : "rain") : state.kind;
  testing?.();
  hum(voice, 0, 0, "test");
  let left = 20;
  const end = ext.setInterval(() => {
    hum(voice, left-- > 0 ? volume : 0, 0, "test");
    if (left < 0) end();
  }, 100);
  testing = end;
}

const page = {
  xml: (w, h) => {
    const half = Math.floor((w - 8) / 2);
    const top = CARD + 62;
    return about(0, 0, w, "sound", "none") +
      heading(2, CARD + 8, "Volume") + menu(0, CARD + 28, half, "volume") +
      heading(half + 10, CARD + 8, "Rain and wind") + menu(half + 8, CARD + 28, half, "source") +
      table(0, top, w, h - top, "kinds");
  },
  setUp(view) {
    view.menu("volume", VOLUMES.map((volume) => [volume, percent(volume)]), volumeRef);
    view.menu("source", SKIES, sourceRef);
    view.table("kinds", [["Sound", ([, name]) => name, 0.4], ["Volume", ([id]) => percent(kept[id]), 0.2], ["Now", ([id]) => near(id), 0.4]], ([id]) => id, ([id]) => (state.kind = id));
  },
  draw(view) {
    const heard = KINDS.filter(([id]) => near(id)).map(([, name]) => name.toLowerCase());
    view.card("sound", {
      title: nameOf(state.kind),
      from: percent(kept[state.kind]),
      status: kept.muted ? "Muted" : heard.length ? "Playing" : "",
      tone: kept.muted ? xml.INK.amber : xml.INK.green,
      counts: kept.muted ? "" : heard.length ? heard.join(", ").replace(/^./, (first) => first.toUpperCase()) : "Quiet",
      buttons: [["Test", test], [kept.muted ? "Unmute" : "Mute all", () => (kept.muted = !kept.muted)]],
    });
    view.tables.kinds.show(KINDS, KINDS.find(([id]) => id === state.kind));
  },
};

new View({
  id: "room_sound",
  title: "Room sounds",
  width: 560,
  height: 480,
  command: ":sounds",
  pages: { sounds: page },
  head: () => ["Room sounds", kept.muted ? "Muted" : KINDS.some(([id]) => kept[id]) ? `${KINDS.filter(([id]) => kept[id]).length} of ${KINDS.length} on` : "All off"],
  watch: [kept, now, state],
});
