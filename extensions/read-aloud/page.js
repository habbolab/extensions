const ext = oc.extension();
const { xml, View, cut, synth, localVoices, voicesIn, languageOf, settings, heard, language, person, voiceOf, read, queue, turn } = ext.parts;
const { INK, CARD, line, heading, menu, checkbox, table, field, action, about } = xml;

const RATES = [[0.7, "Slow"], [1, "Normal"], [1.25, "Quick"], [1.5, "Faster"], [2, "Fastest"]];
const VOLUMES = [[1, "100%"], [0.8, "80%"], [0.6, "60%"], [0.4, "40%"], [0.2, "20%"]];
const LIMITS = [[1, "1 line"], [3, "3 lines"], [5, "5 lines"], [10, "10 lines"]];
const PITCHES = [[0, "Own pitch"], [0.6, "Very low"], [0.8, "Low"], [1, "Middle"], [1.3, "High"], [1.6, "Very high"]];
const READ = [["talk", "Room chat"], ["whisper", "Whispers"], ["private", "Messages"], ["events", "Coming and going"], ["names", "Say names"], ["only", "Only picked"]];

const state = ext.state({ query: "", picked: "" });

const inRoom = () => (ext.game.room?.users ?? []).filter((user) => user.kind === "user" && user.id !== ext.game.me?.id);
// Who is here now, and who you set something for.
function people() {
  const found = new Map(Object.keys(settings.people).map((name) => [name, { name }]));
  for (const user of inRoom()) found.set(user.name, { name: user.name, figure: user.figure, here: true });
  const query = state.query.toLowerCase();
  return [...found.values()].filter(({ name }) => name.toLowerCase().includes(query)).sort((a, b) => Boolean(b.here) - Boolean(a.here) || a.name.localeCompare(b.name));
}
const picked = () => people().find(({ name }) => name === state.picked);

// Only what differs from the usual is kept.
function change(key, value) {
  const { [state.picked]: _, ...rest } = settings.people;
  const own = Object.fromEntries(Object.entries({ ...person(state.picked), [key]: value }).filter(([, each]) => each));
  settings.people = Object.keys(own).length ? { ...rest, [state.picked]: own } : rest;
}
const ofPerson = (key, none) => ({ get: () => person(state.picked)[key] ?? none, set: (value) => state.picked && change(key, value) });
const ref = (key) => ({ get: () => settings[key], set: (value) => (settings[key] = value) });

const shortVoice = (voice) => voice?.name.replace(/ \(.*/, "") ?? "No voice";
const test = () => read(state.picked, state.picked ? `${state.picked}: this is how I sound` : "This is how reading sounds");
const languages = () => [...new Set(localVoices().map(languageOf))].sort().map((code) => [code, new Intl.DisplayNames(["en"], { type: "language" }).of(code)]);
const languageRef = { get: language, set: (value) => (settings.language = value) };

// Below this height the card makes way for the table.
const LOW = 420;
const BUTTONS = ["first", "second", "third"];
let low = false;
const press = [];

const page = {
  xml: (w, h) => {
    low = h < LOW;
    const narrow = w < 660;
    const [rate, volume, limit] = narrow ? [100, 80, 90] : [130, 100, 110];
    const tongue = w - rate - volume - limit - 24;
    const top = low ? 34 : CARD + 8;
    const column = Math.floor(w / 3);
    const boxes = READ.map(([key, caption], at) => checkbox((at % 3) * column, top + 48 + Math.floor(at / 3) * 24, column - 8, key, caption)).join("");
    const filters = top + 102;
    const [voice, pitch] = narrow ? [130, 100] : [190, 130];
    const search = w - voice - pitch - 16;
    const buttons = BUTTONS.map((at, index) => action(index * 108, 0, 100, `low_${at}`, "", index ? "" : "green", 26)).join("");
    return (low ? buttons + line(330, 5, w - 330, "low_status") : about(0, 0, w, "read", "avatar")) +
      heading(2, top, "Speed") + menu(0, top + 18, rate, "rate") +
      heading(rate + 10, top, "Volume") + menu(rate + 8, top + 18, volume, "volume") +
      heading(rate + volume + 18, top, "Waiting") + menu(rate + volume + 16, top + 18, limit, "limit") +
      heading(rate + volume + limit + 26, top, "Language") + menu(rate + volume + limit + 24, top + 18, tongue, "language") +
      boxes +
      field(0, filters, search, "search", "Search") + menu(search + 8, filters, voice, "voice") + menu(w - pitch, filters, pitch, "pitch") +
      table(0, filters + 32, w, h - filters - 32, "people");
  },
  setUp(view) {
    view.menu("rate", RATES, ref("rate"));
    view.menu("volume", VOLUMES, ref("volume"));
    view.menu("limit", LIMITS, ref("limit"));
    view.menu("language", languages, languageRef);
    view.menu("voice", () => [["", "Own voice"], ...voicesIn(language()).map((voice) => [voice.voiceURI, cut(voice.name, view.find("voice").width - 36)])], ofPerson("voice", ""));
    view.menu("pitch", PITCHES, ofPerson("pitch", 0));
    for (const [key] of READ) view.box(key, ref(key));
    view.typed("search", (query) => (state.query = query));
    if (low) BUTTONS.forEach((at, index) => view.onClick(`low_${at}`, () => press[index]()));
    view.table(
      "people",
      [
        ["Person", ({ name }) => cut(name, 180), 0.32],
        ["Voice", ({ name }) => cut(shortVoice(voiceOf(name).voice), 150), 0.28],
        ["Here", ({ here }) => (here ? "yes" : ""), 0.15],
        ["Picked", ({ name }) => (person(name).read ? "yes" : ""), 0.25],
      ],
      ({ name }) => name,
      ({ name }) => (state.picked = state.picked === name ? "" : name),
    );
  },
  draw(view) {
    const one = picked();
    const { speaking, waiting, skipped } = queue.state();
    const me = ext.game.me;
    const { voice } = voiceOf(one?.name ?? "");
    const status = !localVoices().length ? "No voice on this computer" : settings.on ? (speaking ? "Reading" : "Listening") : "Off";
    const tone = !localVoices().length ? INK.amber : settings.on ? INK.green : INK.grey;
    const buttons = [
      [settings.on ? "Turn off" : "Turn on", () => turn(!settings.on)],
      ["Stop", () => queue.stop()],
      one ? [person(one.name).read ? "Unpick" : "Pick", () => change("read", !person(one.name).read)] : ["Test", test],
    ];
    if (low) {
      buttons.forEach(([caption, run], index) => {
        view.write(`low_${BUTTONS[index]}`, caption);
        press[index] = run;
      });
      view.write("low_status", waiting ? `${status}, ${waiting} waiting` : status, view.w - 334);
      view.tint("low_status", tone);
    } else {
      view.card("read", {
        figure: one ? one.figure : me?.figure,
        title: one?.name ?? "Everybody",
        from: one ? shortVoice(voice) : `${voicesIn(language()).length} voices`,
        status,
        tone,
        counts: settings.on ? `${waiting} waiting${skipped ? `, ${skipped} skipped` : ""}` : "Nothing is read",
        line: speaking || heard.last,
        buttons,
      });
    }
    for (const name of ["voice", "pitch"]) {
      view.find(name)[one ? "enable" : "disable"]?.();
      view.find(name).blend = one ? 1 : 0.5;
    }
    const rows = people();
    view.tables.people.show(rows, rows.find(({ name }) => name === state.picked) ?? null);
  },
};

const view = new View({
  id: "read-aloud",
  title: "Read aloud",
  command: ":read",
  pages: { read: page },
  head: () => ["Read aloud", settings.on ? (settings.only ? "Picked people only" : "Everybody") : "Off"],
  watch: [ext.game, settings, state, heard],
});
// Voices come in a moment after the page has loaded.
if (synth()?.addEventListener) ext.listen(synth(), "voiceschanged", () => view.render());
ext.parts = { ...ext.parts, state, view, people };
