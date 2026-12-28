const ext = oc.extension();

const KINDS = [["", "Clear"], ["rain", "Rain"], ["snow", "Snow"], ["leaves", "Leaves"], ["fog", "Fog"], ["thunder", "Thunder"]];
const AMOUNTS = [["light", "Light"], ["normal", "Normal"], ["heavy", "Heavy"]];
const LIGHTS = [["", "As the room"], ["day", "Day"], ["dusk", "Dusk"], ["night", "Night"], ["clock", "My clock"]];
const PLAIN = { kind: "", amount: "normal", light: "" };

const one = (choices, value) => (choices.some(([each]) => each === value) ? value : choices === AMOUNTS ? "normal" : "");
const tidy = (sky) => ({ kind: one(KINDS, sky?.kind), amount: one(AMOUNTS, sky?.amount), light: one(LIGHTS, sky?.light) });

// `all` is the weather of every room, `rooms` has the rooms with their own: { [id]: { name, sky } }.
const kept = ext.state({ all: PLAIN, rooms: {}, flashes: !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches }, { persist: "weather" });
kept.all = tidy(kept.all);
kept.rooms = Object.fromEntries(Object.entries(kept.rooms ?? {}).map(([id, room]) => [id, { name: String(room?.name ?? ""), sky: tidy(room?.sky) }]));

const names = new Map();
let room = ext.game.room?.id ?? 0;
const here = () => room;
const nameOf = (id) => names.get(id) || kept.rooms[id]?.name || `Room ${id}`;
const onlyHere = () => room in kept.rooms;
const skyOf = () => kept.rooms[room]?.sky ?? kept.all;

const own = (id, sky) => ({ ...kept.rooms, [id]: { name: nameOf(id), sky } });
function change(changes) {
  const sky = tidy({ ...skyOf(), ...changes });
  if (onlyHere()) kept.rooms = own(room, sky);
  else kept.all = sky;
}
const forget = (id) => {
  const { [id]: gone, ...rooms } = kept.rooms;
  kept.rooms = rooms;
};
function setOnlyHere(on) {
  if (!room || on === onlyHere()) return;
  if (on) kept.rooms = own(room, { ...kept.all });
  else forget(room);
}

const listeners = new Set();
const enter = (id) => {
  room = id;
  for (const run of listeners) run();
};
ext.packets.intercept("in", "GetGuestRoomResult", ({ values: { data } }) => {
  if (!data?.flatId) return;
  names.set(data.flatId, data.roomName);
  const saved = kept.rooms[data.flatId];
  if (saved && saved.name !== data.roomName) kept.rooms = { ...kept.rooms, [data.flatId]: { ...saved, name: data.roomName } };
});
ext.own(oc.onMessage("RoomReady", ext.guard(({ roomId }) => enter(roomId), "a new room")));
ext.own(oc.onMessage("CloseConnection", ext.guard(() => enter(0), "leaving a room")));

// The colour the room is multiplied by, white for none, at the hours of a day.
const HOURS = [[0, 0x55629e], [5, 0x55629e], [7, 0xeaa888], [9, 0xffffff], [17, 0xffffff], [19, 0xf3a577], [21, 0x55629e], [24, 0x55629e]];
const FIXED = { "": 0xffffff, day: 0xfff0c8, dusk: 0xf3a577, night: 0x55629e };
const between = (a, b, share) => [16, 8, 0].reduce((out, at) => out | (Math.round(((a >> at) & 255) + ((((b >> at) & 255) - ((a >> at) & 255)) * share)) << at), 0);
function lightOf(light, hour) {
  if (light !== "clock") return FIXED[light];
  const next = HOURS.findIndex(([at]) => at > hour);
  const [[from, a], [to, b]] = [HOURS[next - 1], HOURS[next]];
  return between(a, b, (hour - from) / (to - from));
}

ext.parts = { ...ext.parts, KINDS, AMOUNTS, LIGHTS, kept, here, nameOf, onlyHere, setOnlyHere, skyOf, change, forget, lightOf, watchRoom: (run) => listeners.add(run) };
