const ext = oc.extension();
const { store, MINUTE } = ext.parts;

// The room you are in, with what only the hotel can tell about it.
const here = ext.state({ id: 0, since: 0, about: null });

const count = () => {
  if (!here.id) return;
  const now = Date.now();
  store.stayed(here.id, now - here.since, now);
  here.since = now;
};
function leave() {
  count();
  Object.assign(here, { id: 0, about: null });
}
function enter(id) {
  if (here.id === id) return;
  leave();
  store.visit(id);
  Object.assign(here, { since: Date.now(), id });
}
const go = (id) => ext.packets.send("GetGuestRoom", id, 0, 1);
const ask = (id) => ext.packets.send("GetGuestRoom", id, 0, 0);

const roomOf = (data) => ({ id: data.flatId, name: data.roomName, owner: data.ownerName, about: data.description, people: data.userCount, most: data.maxUserCount, door: data.doorMode, picture: data.officialRoomPicRef || "", group: data.habboGroupId, groupName: data.groupName });

ext.packets.intercept("in", "UserObject", ({ values }) => store.open(values.id));
ext.packets.intercept("in", "GetGuestRoomResult", ({ values }) => {
  if (!values.data) return;
  const room = roomOf(values.data);
  store.learn(room);
  if (room.id === here.id) here.about = room;
});
ext.game.on("roomEnter", ({ id }) => enter(id));
ext.game.on("roomLeave", leave);
ext.on("disconnect", leave);
ext.own(count);
ext.setInterval(count, MINUTE);

// Switched on while playing: the player is in a room already.
ext.setTimeout(() => {
  const { me, room } = ext.game;
  if (!me?.id) return;
  store.open(me.id);
  if (!room || here.id) return;
  enter(room.id);
  ask(room.id);
}, 0);

// The address of the picture somebody took of a room, made as the client's navigator does.
const property = (key) => ext.game.engine?.getProperty?.(key) ?? "";
function pictureOf({ id, picture }) {
  const own = picture && !ext.game.engine.getBoolean("new.navigator.official.room.thumbnails.in.amazon");
  const base = property(own ? "image.library.url" : "navigator.thumbnail.url_base");
  return base && `${base}${picture || `${id}.png`}`.replace(/^\/\//, "https://");
}
const loaded = new Map();
const pictures = ext.state({ at: 0 });
// Many rooms have no picture, and that shows only when it is asked for.
function picture(room) {
  const address = pictureOf(room);
  if (address && !loaded.has(address)) {
    loaded.set(address, false);
    ext.ui.bitmap(address).then(() => {
      loaded.set(address, true);
      pictures.at++;
    }, () => {});
  }
  return loaded.get(address) ? address : ext.images["nav/none.png"];
}

// Spots

const at = () => {
  const { me } = ext.game;
  return here.id && Number.isInteger(Math.round(me?.x ?? NaN)) ? [Math.round(me.x), Math.round(me.y)] : null;
};
function save(name) {
  const tile = at();
  if (!tile) return ext.ui.toast("You are not in a room");
  store.mark(here.id, name.trim().slice(0, 40), ...tile);
  ext.ui.toast(`Saved ${name.trim().slice(0, 40)} at ${tile.join(", ")}`);
}
function walk(name) {
  const spot = here.id && store.spot(here.id, name.trim());
  if (spot) ext.game.walk(spot.x, spot.y);
  else ext.ui.toast(here.id ? `There is no spot ${name.trim()} in this room` : "You are not in a room");
}

ext.parts = { ...ext.parts, here, go, ask, roomOf, picture, pictures, pictureOf, save, walk };
