const ext = oc.extension();
const { readHex, between } = ext.parts;

const REAL = {
  back: "room", backColour: "#2f7396", tint: "room", tintColour: "#8f7fe0", strength: 60, speed: 3,
  wallpaper: "", floor: "", landscape: "", walls: "room", wallThickness: 0, floorThickness: 0,
  picture: "", layer: "behind", fit: "own", moves: true, x: 0, y: 0, size: 100, see: 0,
};
const LIMITS = { strength: [5, 100], speed: [1, 10], x: [-9999, 9999], y: [-9999, 9999], size: [5, 800], see: [0, 95] };
const MODES = { back: ["room", "colour", "rainbow"], tint: ["room", "night", "warm", "colour", "rainbow"], walls: ["room", "hidden", "shown"], layer: ["behind", "over"], fit: ["own", "fill"] };
const THICKNESSES = [0, 0.25, 0.5, 1, 2];

const sound = (key, value) => {
  if (typeof value != typeof REAL[key]) return false;
  if (key in LIMITS) return Number.isFinite(value) && value === between(value, ...LIMITS[key]);
  if (key in MODES) return MODES[key].includes(value);
  if (key.endsWith("Thickness")) return THICKNESSES.includes(value);
  return !key.endsWith("Colour") || readHex(value) === value;
};
// Only what differs from the real look is kept.
const tidy = (look) => Object.fromEntries(Object.entries(look ?? {}).filter(([key, value]) => key in REAL && value !== REAL[key] && sound(key, value)));

// `all` is the look of every room, `rooms` has the rooms with one of their own: { [id]: { name, look } }.
const kept = ext.state({ all: {}, rooms: {}, looks: [] }, { persist: "looks" });
kept.all = tidy(kept.all);
kept.rooms = Object.fromEntries(Object.entries(kept.rooms ?? {}).map(([id, room]) => [id, { name: String(room?.name ?? ""), look: tidy(room?.look) }]));
kept.looks = (Array.isArray(kept.looks) ? kept.looks : []).filter(({ name } = {}) => name).map(({ name, look }) => ({ name: String(name), look: tidy(look) }));

const names = new Map();
ext.packets.intercept("in", "GetGuestRoomResult", ({ values: { data } }) => {
  if (!data?.flatId) return;
  names.set(data.flatId, data.roomName);
  const own = kept.rooms[data.flatId];
  if (own && own.name !== data.roomName) kept.rooms = { ...kept.rooms, [data.flatId]: { ...own, name: data.roomName } };
});
const here = () => ext.game.room?.id ?? 0;
const nameOf = (id) => names.get(id) || kept.rooms[id]?.name || `Room ${id}`;

const onlyHere = () => here() in kept.rooms;
const partsOf = (room) => kept.rooms[room]?.look ?? kept.all;
const lookOf = (room = here()) => ({ ...REAL, ...partsOf(room) });
const isReal = (look) => !Object.keys(tidy(look)).some((key) => ["back", "tint", "wallpaper", "floor", "landscape", "walls", "wallThickness", "floorThickness", "picture"].includes(key));

const put = (look) => {
  if (onlyHere()) kept.rooms = { ...kept.rooms, [here()]: { name: nameOf(here()), look: tidy(look) } };
  else kept.all = tidy(look);
};
const change = (changes) => put({ ...lookOf(), ...changes });
const reset = () => put({});
function setOnlyHere(on) {
  if (!here() || on === onlyHere()) return;
  const { [here()]: own, ...rooms } = kept.rooms;
  kept.rooms = on ? { ...rooms, [here()]: { name: nameOf(here()), look: { ...kept.all } } } : rooms;
}
const saveLook = (name) => {
  const saved = { name: name.trim() || `Look ${kept.looks.length + 1}`, look: tidy(lookOf()) };
  kept.looks = [...kept.looks.filter((look) => look.name !== saved.name), saved];
  return saved;
};
const removeLook = (saved) => (kept.looks = kept.looks.filter((look) => look !== saved));
const forgetRoom = (id) => {
  const { [id]: gone, ...rooms } = kept.rooms;
  kept.rooms = rooms;
};

ext.parts = { ...ext.parts, REAL, LIMITS, kept, tidy, here, nameOf, lookOf, isReal, onlyHere, setOnlyHere, change, put, reset, saveLook, removeLook, forgetRoom };
