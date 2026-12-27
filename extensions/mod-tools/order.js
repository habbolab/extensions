const ext = oc.extension();

const USER = 100;
const RIGHTS = 1, GROUP_ADMIN = 3, OWNER = 4;
const BANS = { hour: "RWUAM_BAN_USER_HOUR", day: "RWUAM_BAN_USER_DAY", forever: "RWUAM_BAN_USER_PERM" };
const LENGTHS = { hour: "for an hour", day: "for a day", forever: "forever" };
const NAMES = { mute: "Mute", kick: "Kick", ban: "Ban" };

const settings = ext.state({ minutes: 5, length: "hour" }, { persist: true });
const click = ext.state({ to: "" });
const muted = ext.list("muted", { persist: true, max: 200 });
const banned = ext.list("banned");
const names = new Map();
const engine = () => ext.game.engine;
const session = () => ext.game.session;
const roomName = (id = ext.game.room?.id) => names.get(id) || `Room ${id}`;

ext.packets.intercept("in", "GetGuestRoomResult", ({ values: { data } }) => {
  if (data?.flatId) names.set(data.flatId, data.roomName);
});

// Who may do what is up to the settings of the room, read the way the client reads them for its own buttons.
const isOwner = () => Boolean(session()?.isRoomOwner) || (session()?.roomControllerLevel ?? 0) >= OWNER;
const may = (action) => {
  const room = session();
  if (!room) return false;
  const level = room.roomControllerLevel ?? 0;
  const rules = room.roomModerationSettings;
  const who = rules && { mute: rules.whoCanMute, kick: rules.whoCanKick, ban: rules.whoCanBan }[action];
  const rights = level === RIGHTS || level >= OWNER;
  const group = room.isGuildRoom && level >= GROUP_ADMIN;
  if (who === 2 && action === "kick") return true;
  if (who === 1) return rights;
  if (who === 4) return group;
  if (who === 5) return rights || group;
  return level >= OWNER;
};

const dataOf = (person) => session()?.userDataManager?.getUserDataByIndex(person.index) ?? null;
const levelOf = (person) => engine()?.getRoomObject(engine().activeRoomId, person.index, USER)?.getModel()?.getNumber("figure_flat_control") || 0;
const friends = () => {
  const list = engine()?.catalog?.friendList;
  return list?._view ? list : null;
};
const people = () => (ext.game.room?.users ?? []).filter(({ id, kind }) => kind === "user" && id !== ext.game.me?.id);
const about = (person) => {
  const level = levelOf(person);
  const staff = Boolean(dataOf(person)?.isModerator) || level > OWNER;
  return { staff, owner: level === OWNER, rights: level > 0, friend: Boolean(friends()?.getFriend(person.id)) };
};
const canTouch = (person) => levelOf(person) < OWNER && !dataOf(person)?.isModerator;
// Why a click leaves somebody alone.
const spared = (person) => {
  const { staff, rights, friend } = about(person);
  if (staff) return "is staff";
  if (rights) return "has rights here";
  if (!friends()) return "could be a friend, your friends are not read yet";
  return friend ? "is your friend" : "";
};

const minutesLeft = (person) => {
  const entry = muted.find(({ id, room }) => id === person.id && room === ext.game.room?.id);
  return entry && entry.until > Date.now() ? Math.ceil((entry.until - Date.now()) / 60000) : 0;
};
const note = (person, minutes) => {
  const room = ext.game.room.id;
  muted.remove(({ id, room: where, until }) => until <= Date.now() || (id === person.id && where === room));
  muted.push({ id: person.id, name: person.name, room, until: Date.now() + minutes * 60000 });
};

let leaving = false;
ext.packets.intercept("out", "OpenFlatConnection", () => {
  leaving = true;
  click.to = "";
  ext.setTimeout(() => (leaving = false), 8000);
});
const isIn = (room) => !leaving && ext.game.room?.id === room;

const HOW = {
  mute: () => `for ${settings.minutes} minutes`,
  kick: () => "",
  ban: () => LENGTHS[settings.length],
};
const SEND = {
  mute: (person, { minutes }) => {
    session().muteUser(person.id, minutes);
    note(person, minutes);
  },
  kick: (person) => session().kickUser(person.id),
  ban: (person, { length }) => {
    session().banUserWithDuration(person.id, BANS[length]);
    ext.setTimeout(askBanned, 1000);
  },
};
const describe = (action, person) => [NAMES[action], person.name, HOW[action]()].filter(Boolean).join(" ");
const act = async (action, person, question = "") => {
  if (!may(action) || !canTouch(person)) return false;
  const room = ext.game.room.id;
  const chosen = { minutes: settings.minutes, length: settings.length };
  if (question && !(await ext.ui.confirm(question, { yes: NAMES[action] }))) return false;
  const still = isIn(room) && people().find(({ id }) => id === person.id);
  if (!still || !may(action) || !canTouch(still)) {
    ext.ui.toast(isIn(room) ? `${person.name} is not here any more.` : "You are not in that room any more.");
    return false;
  }
  SEND[action](still, chosen);
  return true;
};
const order = (action, person) => act(action, person, action === "mute" ? "" : `${describe(action, person)}, in ${roomName()}?`);

const askBanned = () => {
  if (isOwner() && ext.game.room) ext.packets.send("GetBannedUsersFromRoom", ext.game.room.id);
};
ext.packets.intercept("in", "BannedUsersFromRoom", ({ values: { roomId, bannedUsers } }) => {
  if (roomId !== ext.game.room?.id) return;
  const fresh = bannedUsers.map(({ userId, userName }) => ({ id: userId, name: userName }));
  banned.clear();
  banned.push(...fresh);
});
ext.packets.intercept("in", "UserUnbannedFromRoom", ({ values: { roomId, userId } }) => roomId === ext.game.room?.id && banned.remove(({ id }) => id === userId));
const unban = ({ id }) => isOwner() && !leaving && ext.packets.send("UnbanUserFromRoom", id, ext.game.room.id);

ext.game.on("roomEnter", () => {
  leaving = false;
  click.to = "";
  banned.clear();
});
ext.game.on("roomLeave", () => {
  click.to = "";
  banned.clear();
});

ext.parts = { ...ext.parts, settings, click, muted, banned, NAMES, HOW, roomName, isOwner, may, people, about, canTouch, spared, minutesLeft, act, order, askBanned, unban };
