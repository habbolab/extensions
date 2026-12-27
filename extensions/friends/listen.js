const ext = oc.extension();
const { store, MINUTE } = ext.parts;
const { live, categories, changes, changed, save, open, person, touch, meet, forget } = store;

const TOGETHER = 1200;
const LATEST = 100;
const options = ext.state({ who: "none", on: true, off: false, away: false }, { persist: "options" });
const latest = ext.list("latest", { max: LATEST });

const link = (address) => ext.ui.windowManager?.context?.createLinkEvent(address);
const chat = (id) => link(`messenger/${id}`);

// Notes

const permission = () => globalThis.Notification?.permission ?? "missing";
const away = () => document.hidden || !document.hasFocus();
const notifies = () => options.away && permission() === "granted";
async function setAway(on) {
  if (on && permission() === "default") await Notification.requestPermission();
  options.away = on;
  changed();
}
function tell(title, text, onClick) {
  if (!notifies() || !away()) return false;
  try {
    const note = new Notification(title, { body: text, silent: true, tag: `openclient ${title}` });
    note.onclick = ext.guard(() => {
      window.focus();
      note.close();
      onClick?.();
    }, "a note");
    return true;
  } catch {
    return false;
  }
}

const wants = (id) => options.who === "all" || (options.who === "some" && Boolean(person(id).notice));
const wanted = () => new Set(store.friends().filter(({ id }) => wants(id)).map(({ id }) => id));
// A click on somebody starts from who gets one now.
function toggle(id) {
  if (options.who !== "some") {
    const now = wanted();
    for (const friend of store.friends()) touch(friend.id, { notice: now.has(friend.id) });
    options.who = "some";
  }
  touch(id, { notice: !person(id).notice });
  save();
}

const waiting = { online: [], offline: [] };
const names = (list) => (list.length > 3 ? `${list.slice(0, 2).join(", ")} and ${list.length - 2} more` : list.join(", ").replace(/, ([^,]*)$/, " and $1"));
function turned({ id, name, online }) {
  latest.push({ at: Date.now(), name, what: online ? "Online" : "Offline" });
  if (!wants(id) || !(online ? options.on : options.off)) return;
  const what = online ? "online" : "offline";
  if (waiting[what].push(name) > 1) return;
  ext.setTimeout(() => {
    const all = waiting[what].splice(0);
    const text = `${names(all)} ${all.length > 1 ? "are" : "is"} ${what}`;
    if (!tell("Friends", text)) ext.ui.toast(text, { title: "Friends" });
  }, TOGETHER);
}

// The hotel

const listen = (name, run) => ext.packets.intercept("in", name, ({ values }) => run(values));
listen("UserObject", ({ id }) => open(id));
const name = (list) => list?.forEach(({ id, name }) => categories.set(id, name));
listen("MessengerInit", (values) => name(values.categories));
listen("FriendListFragment", ({ friendFragment, fragmentNo, totalFragments }) => {
  for (const friend of friendFragment) meet(friend);
  if (fragmentNo >= totalFragments - 1) changes.loaded = true;
  look();
  save();
});
listen("FriendListUpdate", ({ cats, addedFriends, updatedFriends, removedFriendIds }) => {
  name(cats);
  for (const id of removedFriendIds) forget(id);
  for (const friend of [...addedFriends, ...updatedFriends]) {
    const change = meet(friend);
    if (change) turned(change);
  }
  save();
});
listen("ExtendedProfile", ({ data }) => {
  if (!live.has(data?.userId)) return;
  const now = Date.now();
  const seconds = data.lastAccessSinceInSeconds;
  const hidden = seconds < 0;
  touch(data.userId, { asked: now, hidden, ...(!hidden && !live.get(data.userId).online && { last: now - seconds * 1000 }) });
  save();
});

ext.game.on("whisper", ({ user, text }) => {
  if (user?.kind === "user" && user.id !== ext.game.me?.id) tell(user.name, text);
});
// What was sent while you were gone comes at the login, all at once.
listen("NewConsole", ({ chatId, senderId, senderName, messageText, secondsSinceSent }) => {
  if (chatId > 0 && senderId !== ext.game.me?.id && secondsSinceSent * 1000 < MINUTE) tell(senderName, messageText || "Sent an icon", () => chat(senderId));
});

// Rooms: who is in the one you are in.

const here = { id: 0, name: "" };
const at = (user, room) => {
  const friend = user?.kind === "user" && live.get(user.id);
  if (!friend) return false;
  friend.room = room;
  if (room) touch(user.id, { room, met: Date.now() });
  return true;
};
const look = () => here.id && ext.game.room?.users.forEach((user) => at(user, here.name));
ext.game.on("roomEnter", ({ id }) => {
  leave();
  Object.assign(here, { id, name: `Room ${id}` });
});
ext.game.on("userJoin", ({ user }) => at(user, here.name) && save());
ext.game.on("userLeave", ({ user }) => at(user, "") && changed());
function leave() {
  for (const friend of live.values()) friend.room = "";
  Object.assign(here, { id: 0, name: "" });
  changed();
}
ext.game.on("roomLeave", leave);
listen("GetGuestRoomResult", ({ data }) => {
  if (!data || data.flatId !== here.id) return;
  here.name = data.roomName;
  look();
  save();
});

ext.on("disconnect", () => {
  store.stamp();
  leave();
});
ext.own(() => store.stamp());
ext.setInterval(() => store.stamp(), 5 * MINUTE);

// Switched on while playing: the client has the list already.
ext.setTimeout(() => {
  const { me, room } = ext.game;
  const List = oc.class("IIDHabboFriendList");
  if (!me?.id || live.size || !List) return;
  open(me.id);
  ext.ui.windowManager?.context?.queueInterface(new List(), (_, list) => {
    for (const friend of list?.getFriends() ?? []) meet(friend);
    if (list?.hasfriendsListInitialized) changes.loaded = true;
  });
  if (room) {
    Object.assign(here, { id: room.id, name: `Room ${room.id}` });
    look();
    ext.packets.send("GetGuestRoom", room.id, 0, 0);
  }
  save();
}, 0);

ext.parts = { ...ext.parts, options, latest, chat, permission, setAway, toggle, wants, here };
