const ext = oc.extension();
const { View, xml, INK, KINDS, STEP, levels, volumeOf, isMuted, stateOf, setVolume, toggle, muteAll, reset, songs, soundFurni, test, titleOf, furni, paint } = ext.parts;
const { about, field, table, action, CARD } = xml;

const BUTTON = CARD + 8;
const LIST = CARD + 44;
const state = ext.state({ kind: "music", furni: "", song: 0, find: "" });
const has = (words) => words.toLowerCase().includes(state.find.trim().toLowerCase());

// The buttons of a card for one sound.
const controls = (key, more = []) => [
  [isMuted(key) ? "Unmute" : "Mute", () => toggle(key)],
  ["Louder", () => setVolume(key, isMuted(key) ? volumeOf(key) : volumeOf(key) + STEP)],
  ["Softer", () => setVolume(key, volumeOf(key) - STEP)],
  ...more,
].slice(0, 3);
const tone = (key) => (isMuted(key) || levels.all || !volumeOf(key) ? INK.red : INK.green);

const pages = {};
const page = (id, kind, columns, keyOf, pick, draw) =>
  (pages[id] = {
    xml: (w, h) =>
      about(0, 0, w, id, kind) + field(0, BUTTON, w - (id === "sounds" ? 332 : 232), `${id}_find`, "Search") +
      (id === "sounds" ? action(w - 324, BUTTON, 92, "test", "Test", "", 28) : "") +
      action(w - 224, BUTTON, 108, `${id}_reset`, "Reset", "", 28) + action(w - 108, BUTTON, 108, `${id}_all`, "Mute all", "", 28) +
      table(0, LIST, w, h - LIST, `${id}_list`),
    setUp(view) {
      view.table(`${id}_list`, columns, keyOf, pick);
      view.typed(`${id}_find`, (words) => (state.find = words));
      view.onClick(`${id}_all`, muteAll);
      view.onClick(`${id}_reset`, reset);
      if (id === "sounds") view.onClick("test", () => test(state.kind));
    },
    draw(view) {
      view.write(`${id}_all`, levels.all ? "Unmute all" : "Mute all");
      view.show(`${id}_reset`, levels.all || Object.keys({ ...levels.volumes, ...levels.muted }).length > 0);
      draw.call(this, view);
    },
  });

const kindRows = () => Object.entries(KINDS).map(([id, kind]) => ({ id, ...kind }));
page("sounds", "none",
  [["Sound", (row) => row.title, 0.36], ["From", (row) => row.from, 0.46], ["Volume", (row) => stateOf(`kind ${row.id}`), 0.18]],
  (row) => row.id,
  (row) => (state.kind = row.id),
  (view) => {
    const rows = kindRows().filter((row) => has(`${row.title} ${row.from}`));
    const kind = KINDS[state.kind];
    const key = `kind ${state.kind}`;
    view.show("test", Boolean(kind.test));
    view.tables.sounds_list.show(rows, rows.find((row) => row.id === state.kind));
    view.card("sounds", {
      title: kind.title,
      from: kind.from,
      status: levels.all ? "Everything muted" : stateOf(key),
      tone: tone(key),
      buttons: controls(key),
    });
  });

// Furni with a setting stays listed, so it can be set back from anywhere.
const furniRows = () => {
  const set = Object.keys({ ...levels.volumes, ...levels.muted }).filter((key) => key.startsWith("furni ")).map((key) => key.slice(6));
  const here = soundFurni();
  return [...new Set([...here, ...set])].map((name) => ({ name, title: titleOf(name), here: here.includes(name) })).sort((a, b) => a.title.localeCompare(b.title));
};
page("furni", "picture",
  [["Furni", (row) => row.title, 0.62], ["Here", (row) => (row.here ? "Yes" : ""), 0.18], ["Volume", (row) => stateOf(`furni ${row.name}`), 0.2]],
  (row) => row.name,
  (row) => (state.furni = row.name),
  (view) => {
    const all = furniRows();
    const rows = all.filter((row) => has(row.title));
    const row = all.find(({ name }) => name === state.furni) ?? all[0];
    const key = row && `furni ${row.name}`;
    view.tables.furni_list.show(rows, rows.find(({ name }) => name === row?.name));
    view.card("furni", row ? { title: row.title, from: row.here ? "In this room" : "Not in this room", status: stateOf(key), tone: tone(key), buttons: controls(key) } : { title: "No sound furni here" });
    const data = row && furni(row.name);
    paint(view, "furni_picture", data ? { key: `f ${row.name}`, typeId: data.id, wall: false } : null);
  });

page("songs", "none",
  [["Song", (row) => row.name, 0.52], ["By", (row) => row.creator, 0.3], ["Volume", (row) => stateOf(`song ${row.id}`), 0.18]],
  (row) => row.id,
  (row) => (state.song = row.id),
  (view) => {
    const all = [...songs].reverse();
    const rows = all.filter((row) => has(`${row.name} ${row.creator}`));
    const row = all.find(({ id }) => id === state.song) ?? all[0];
    const key = row && `song ${row.id}`;
    view.tables.songs_list.show(rows, rows.find(({ id }) => id === row?.id));
    view.card("songs", row ? { title: row.name, from: row.creator, status: stateOf(key), tone: tone(key), buttons: controls(key) } : { title: "No song heard yet" });
  });

const view = new View({
  id: "sound-mixer",
  title: "Sound mixer",
  sections: [["sounds", "Sounds"], ["furni", "Furni"], ["songs", "Songs"]],
  pages,
  head: () => ["Sound mixer", levels.all ? "Everything muted" : "Only what you hear"],
  watch: [levels, state, songs, ext.game],
  command: ":mixer",
});
view.redraw = () => view.render();
ext.parts.view = view;
