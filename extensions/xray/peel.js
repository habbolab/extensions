const ext = oc.extension();
const { forPhoto, leaveOut } = ext.parts;

const FLOOR = 10;
const WALL = 20;
const USER = 100;
// The effects the players of a team wear.
const TEAMS = new Set([33, 34, 35, 36, 40, 41, 42, 43, 223, 224, 225, 226]);
// A game timer that changed this long ago still runs.
const TICKING = 5000;

const choice = ext.state({ height: null, types: [] });
const keyOf = ({ id, wall }) => `${wall ? WALL : FLOOR} ${id}`;
const items = () => [...(ext.game.room?.furni ?? []), ...(ext.game.room?.wallItems ?? [])];
const rights = () => (ext.game.room?.controllerLevel ?? 0) > 0 || Boolean(ext.game.room?.isOwner);

let ticked = 0;
function tick(id) {
  const item = ext.game.room?.furni.find((each) => each.id === id);
  if (/_counter(\*\d+)?$|_clock_counter/.test(item?.className ?? "")) ticked = Date.now();
}
ext.own(oc.onMessage("ObjectDataUpdate", ext.guard((parser) => tick(Number(parser.id)), "a game timer")));
ext.own(oc.onMessage("ObjectsDataUpdate", ext.guard((parser) => {
  for (let at = 0; at < parser.objectCount; at++) tick(Number(parser.getObjectData(at).id));
}, "a game timer")));

function inTeam() {
  const engine = ext.game.engine;
  const variable = oc.class("RoomObjectVariableEnum")?.FIGURE_EFFECT ?? "figure_effect";
  return (ext.game.room?.users ?? []).some(({ index }) => TEAMS.has(engine.getRoomObject(engine.activeRoomId, index, USER)?.getModel().getNumber(variable)));
}
// Why nothing is peeled away now, or "" when it may be.
function why() {
  if (!ext.game.room) return "Not in a room";
  if (!rights()) return "No rights in this room";
  if (ext.game.engine.getActiveRoomIsPlayingGame() || inTeam() || Date.now() - ticked < TICKING) return "Not during a game";
  return "";
}

const peeled = (item) => choice.types.includes(item.className) || (choice.height !== null && !item.wall && item.z >= choice.height - 0.001);

let hidden = new Set();
let stop = null;
const hides = (object) => {
  const engine = ext.game.engine;
  const category = engine.getRoomObjectCategory(object.getType());
  if (category !== FLOOR && category !== WALL) return false;
  const id = object.getId();
  return hidden.has(`${category} ${id}`) && engine.getRoomObject(engine.activeRoomId, id, category) === object;
};
function restore() {
  stop?.();
  stop = null;
}
// Brings what is hidden in line with the choice. Gives how many furni are.
function apply(on) {
  hidden = new Set(on && !why() ? items().filter(peeled).map(keyOf) : []);
  if (!hidden.size) restore();
  else stop ??= leaveOut(hides);
  return hidden.size;
}
// A photo for the hotel shows everything that is in the room.
forPhoto(() => {
  if (!stop) return;
  restore();
  return () => (stop = leaveOut(hides));
});

const forget = () => Object.assign(choice, { height: null, types: [] });

ext.parts = { ...ext.parts, choice, apply, why, peeled, items, forget };
