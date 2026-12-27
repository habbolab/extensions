const ext = oc.extension();
const { store, here, roomOf } = ext.parts;

const ANSWER = 8000;
const SEARCH = "hotel_view";
const OPEN = 0;

const found = ext.state({ rooms: [], id: 0, busy: false, note: "" });
const shown = new Set();
let waiting = null;

// The answer to a search of ours is not for the navigator: that keeps what it shows.
ext.packets.intercept("in", "NavigatorSearchResultBlocks", (message) => {
  const result = message.values.searchResult;
  if (!waiting || result?.searchCodeOriginal !== waiting.code || (result.filteringData ?? "").toLowerCase() !== waiting.words.toLowerCase()) return;
  message.block();
  waiting.done(result.blocks.flatMap(({ guestRooms }) => guestRooms));
});

async function look(source, words = "") {
  if (waiting) return;
  const text = words.trim();
  Object.assign(found, { busy: true, note: "" });
  const rooms = await new Promise((done) => {
    waiting = { code: text ? SEARCH : source, words: text, done };
    ext.setTimeout(() => done(null), ANSWER);
    ext.packets.send("NewNavigatorSearch", waiting.code, text);
  });
  waiting = null;
  shown.clear();
  const each = new Map((rooms ?? []).map((data) => [data.flatId, roomOf(data)]));
  each.delete(here.id);
  Object.assign(found, { busy: false, note: rooms ? "Nothing found" : "The hotel did not answer", rooms: [...each.values()], id: 0 });
  next();
}
function next(random = Math.random) {
  const open = found.rooms.filter(({ id, door }) => door === OPEN && id !== here.id);
  const all = open.length ? open : found.rooms;
  if (!all.length) return;
  let left = all.filter(({ id }) => !shown.has(id));
  if (!left.length) {
    shown.clear();
    left = all.filter(({ id }) => id !== found.id || all.length === 1);
  }
  found.id = left[Math.floor(random() * left.length)].id;
  shown.add(found.id);
}

// A small tick in the navigator for the rooms you were in.
const { node } = ext.ui.xml;
const MARK = `<layout name="been"><window>${node("bitmap", { x: 0, y: 0, width: 16, height: 16, params: 16, style: 0, name: "been" })}</window></layout>`;
let tick = null;
let navigator = null;
ext.ui.bitmap(ext.images["nav/been.png"]).then((bitmap) => (tick = bitmap)).catch(() => {});
ext.wrap("RoomEntryElementFactory", "updateCommonEntryElements", function (next, element, data, isTile) {
  const result = next(element, data, isTile);
  navigator = this._navigator;
  if (!tick || !store.room(data.flatId)) return result;
  const door = element.findChildByName("doormode_icon");
  const name = element.findChildByName("room_name");
  const mark = door?.parent && ext.ui.build(MARK);
  if (!mark) return result;
  Object.assign(mark, { disposesBitmap: false, bitmap: tick, x: isTile ? door.x : door.x - 17, y: isTile ? door.y - 17 : door.y });
  if (!isTile && name) name.width -= 24;
  door.parent.addChild(mark);
  return result;
});

// Draws the list again without the ticks, once the wrap is gone.
ext.own(() => navigator && setTimeout(() => {
  navigator.newResultsRendered = false;
  navigator.refresh();
}));

ext.parts = { ...ext.parts, found, look, next };
