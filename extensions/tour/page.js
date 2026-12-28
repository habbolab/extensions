const ext = oc.extension();
const { View, xml, INK, SPOTS, TEXT, CODE, clean, encode, decode, seen, look, walk, roomId, roomName, onVisit } = ext.parts;
const { about, table, action, field, CARD } = xml;

// The launcher has no place to save a file to.
const SAVES = !globalThis.openclientLaunch;

const kept = ext.state({ tours: {} }, { persist: true });
const picked = ext.state({ spot: -1, problem: "", note: "" });
const spots = () => kept.tours[roomId()] ?? [];
const owner = () => Boolean(ext.game.room?.isOwner);
const spot = () => spots()[picked.spot];
const setSpots = (list) => (kept.tours = { ...kept.tours, [roomId()]: list });
const change = (changes) => spot() && setSpots(spots().map((each, at) => (at === picked.spot ? { ...each, ...changes } : each)));
const say = (note, problem = "") => Object.assign(picked, { note, problem });
onVisit((named) => !named && Object.assign(picked, { spot: -1, problem: "", note: "" }));

function add() {
  if (!owner() || spots().length >= SPOTS) return;
  setSpots([...spots(), { ...seen(), text: "" }]);
  picked.spot = spots().length - 1;
}
function earlier() {
  const at = picked.spot;
  if (!owner() || at < 1) return;
  const list = [...spots()];
  [list[at - 1], list[at]] = [list[at], list[at - 1]];
  setSpots(list);
  picked.spot = at - 1;
}
function remove() {
  if (!owner() || !spot()) return;
  setSpots(spots().filter((_, at) => at !== picked.spot));
  picked.spot = Math.min(picked.spot, spots().length - 1);
}

async function load(code) {
  const room = roomId();
  if (!room) return say("", "Go into a room first");
  try {
    const tour = await decode(code);
    // Asked for in one room, so only ever for that room.
    if (roomId() !== room) return;
    if (tour.room !== room) return say("", "This tour is for another room");
    if (owner() && spots().length && !(await ext.ui.confirm(`Replace the ${spots().length} spots of this room with ${tour.spots.length} from the code?`))) return;
    if (roomId() !== room) return;
    setSpots(tour.spots);
    picked.spot = 0;
    view.fill("code", "");
    view.show("code_hint", true);
    say("Tour loaded");
  } catch (error) {
    say("", error.message);
  }
}
function openFile() {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".tour,.txt" });
  input.addEventListener("change", ext.guard(async () => {
    const [file] = input.files;
    if (file) await load(file.size > CODE * 2 ? "" : await file.text());
  }, "opening a tour"));
  input.click();
}
async function copy() {
  try {
    await navigator.clipboard.writeText(await encode(roomId(), spots()));
    say("Code copied");
  } catch (error) {
    say("", error.message || "Copying did not work");
  }
}
async function save() {
  try {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([await encode(roomId(), spots())], { type: "text/plain" }));
    link.download = `tour-${roomId()}.tour`;
    link.click();
    ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    say("File saved");
  } catch (error) {
    say("", error.message);
  }
}
function start() {
  if (walk(spots())) view.close();
}

const EDIT = CARD + 8;
const BUTTONS = EDIT + 30;
const LIST = BUTTONS + 32;
const COLUMNS = [["Spot", (row) => row.number, 0.1], ["Zoom", (row) => `${row.zoom}%`, 0.14], ["Text", (row) => row.text, 0.76]];

const pages = {
  tour: {
    xml(w, h) {
      return (
        about(0, 0, w, "tour", "none") +
        field(0, EDIT, w, "text", "Text") +
        action(0, BUTTONS, 100, "add", "Add spot", "green") + action(108, BUTTONS, 100, "take", "Use view") +
        action(w - 208, BUTTONS, 100, "up", "Move up") + action(w - 100, BUTTONS, 100, "remove", "Remove") +
        table(0, LIST, w, h - LIST - 34, "list") +
        field(0, h - 26, w - 216, "code", "Tour code") + action(w - 208, h - 27, 100, "load", "Load") + action(w - 100, h - 27, 100, "file", "Open file")
      );
    },
    setUp(view) {
      view.typed("text", (text) => !view.filling && owner() && change({ text: clean(text).slice(0, TEXT) }));
      view.typed("code");
      view.table("list", COLUMNS, (row) => row.number, (row) => {
        picked.spot = row.number - 1;
        if (spot()) look(spot());
      });
      view.onClick("add", add);
      view.onClick("take", () => owner() && change(seen()));
      view.onClick("up", earlier);
      view.onClick("remove", remove);
      view.onClick("load", () => load(view.valueOf("code")));
      view.onClick("file", openFile);
    },
    draw(view) {
      const count = spots().length;
      const mine = owner();
      const one = spot();
      view.show("add", mine && count < SPOTS);
      for (const name of ["take", "up", "remove"]) view.show(name, mine && Boolean(one));
      view.find("text")[mine && one ? "enable" : "disable"]();
      const text = one?.text ?? "";
      if (view.valueOf("text") !== text) {
        view.filling = true;
        view.setText("text", text);
        view.filling = false;
      }
      view.show("text_hint", !text);
      view.card("tour", {
        title: !roomId() ? "No room" : count ? `${count} spot${count === 1 ? "" : "s"}` : "No tour yet",
        from: roomId() ? roomName() : "",
        status: picked.problem || picked.note,
        tone: picked.problem ? INK.red : INK.green,
        counts: !roomId() ? "" : mine ? "Your room" : "",
        buttons: count ? [["Start tour", start], mine ? ["Copy code", copy] : null, mine && SAVES ? ["Save file", save] : null] : [],
      });
      view.tables.list.show(spots().map((each, at) => ({ ...each, number: at + 1 })), one ? { number: picked.spot + 1 } : null);
    },
  },
};

const view = new View({
  id: "tour",
  title: "Room tour",
  width: 620,
  height: 520,
  command: ":tour",
  pages,
  head: () => ["Room tour", roomId() ? roomName() : "No room"],
  watch: [ext.game, kept, picked, { watch: onVisit }],
});
ext.parts.view = view;
Object.assign(ext.parts, { kept, load, add });
