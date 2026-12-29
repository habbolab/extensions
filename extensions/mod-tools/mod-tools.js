const ext = oc.extension();
const MODERATOR = 5;
const LINES = 300;
const ROOMS = 40;
const ANSWER_DELAY = 50;
const { Packet } = oc;
const stored = (key) => {
  const value = ext.storage.get(key, {});
  return new Map(value && typeof value == "object" && !Array.isArray(value) ? Object.entries(value) : []);
};
const rooms = stored("rooms");
const visits = stored("visits");
for (const [key, room] of rooms) {
  if (!room || typeof room != "object") rooms.delete(key);
  else Object.assign(room, { lines: Array.isArray(room.lines) ? room.lines : [], tags: Array.isArray(room.tags) ? room.tags : [] });
}
for (const [key, list] of visits) if (!Array.isArray(list)) visits.delete(key);
let own = null;
let ownTop = null;

const session = () => ext.game.engine?.sessionDataManager ?? null;
const save = () => {
  const keep = [...rooms].sort((a, b) => b[1].seen - a[1].seen).slice(0, ROOMS);
  ext.storage.set("rooms", Object.fromEntries(keep));
  const recent = [...visits].sort((a, b) => (b[1].at(-1)?.time ?? 0) - (a[1].at(-1)?.time ?? 0)).slice(0, 500);
  ext.storage.set("visits", Object.fromEntries(recent));
};
let saving = null;
const later = () => {
  saving ??= ext.setTimeout(() => {
    saving = null;
    save();
  }, 5000);
};

const roomOf = (id) => {
  let room = rooms.get(String(id));
  if (!room) rooms.set(String(id), (room = { id, name: `Room ${id}`, description: "", tags: [], ownerId: 0, ownerName: "", lines: [], seen: Date.now() }));
  return room;
};
const clock = (time) => new Date(time).toTimeString().slice(0, 5);

ext.packets.intercept("in", "GetGuestRoomResult", (message) => {
  const data = message.values.data;
  if (!data?.flatId) return;
  Object.assign(roomOf(data.flatId), { name: data.roomName, description: data.description ?? "", tags: [...(data.tags ?? [])], ownerId: data.ownerId, ownerName: data.ownerName, userCount: data.userCount, seen: Date.now() });
  later();
});
ext.game.on("message", ({ user, text, type }) => {
  const id = ext.game.room?.id;
  if (!id || !user) return;
  const room = roomOf(id);
  room.lines.push({ time: Date.now(), id: user.id, name: user.name, text: type === "chat" ? text : `(${type}) ${text}` });
  if (room.lines.length > LINES) room.lines.splice(0, room.lines.length - LINES);
  room.seen = Date.now();
  later();
});
const visited = (user, room) => {
  const list = visits.get(String(user.id)) ?? [];
  if (list.at(-1)?.room === room && Date.now() - list.at(-1).time < 60000) return;
  list.push({ room, time: Date.now(), name: user.name });
  visits.set(String(user.id), list.slice(-50));
  later();
};
ext.game.on("userJoin", ({ user }) => {
  const id = ext.game.room?.id;
  if (id && user?.id && user.kind === "user") visited(user, id);
});
ext.game.on("roomEnter", ({ id }) => {
  const me = ext.game.me;
  if (me && id) visited(me, id);
});

const record = (packet, room, lines) => {
  packet.append(1, "y");
  packet.append(2, "u");
  packet.append("roomId", "s").append(1, "y").append(room.id, "i");
  packet.append("roomName", "s").append(2, "y").append(room.name, "s");
  packet.append(lines.length, "u");
  for (const line of lines) packet.append(clock(line.time), "s").append(line.id, "i").append(line.name, "s").append(line.text, "s").append(false, "b");
};

const answer = {
  GetModeratorRoomInfo: ([id]) => {
    const room = roomOf(id);
    const current = ext.game.room?.id === id ? ext.game.room : null;
    const packet = Packet.of("in", "ModeratorRoomInfo");
    packet.append(id, "i").append(current ? current.users.length : room.userCount ?? 0, "i");
    packet.append(Boolean(current?.users.some((user) => user.id === room.ownerId)), "b").append(room.ownerId, "i").append(room.ownerName, "s");
    packet.append(true, "b").append(room.name, "s").append(room.description, "s").append(room.tags.length, "i");
    for (const tag of room.tags) packet.append(tag, "s");
    return packet;
  },
  GetRoomChatlog: ([, id]) => {
    const room = roomOf(id);
    const packet = Packet.of("in", "RoomChatlog");
    record(packet, room, room.lines.slice(-150));
    return packet;
  },
  GetUserChatlog: ([id]) => {
    const name = ext.game.room?.user(id)?.name ?? [...rooms.values()].flatMap((room) => room.lines).find((line) => line.id === id)?.name ?? `User ${id}`;
    const spoken = [...rooms.values()].filter((room) => room.lines.some((line) => line.id === id)).sort((a, b) => b.seen - a.seen).slice(0, 10);
    const packet = Packet.of("in", "UserChatlog");
    packet.append(id, "i").append(name, "s").append(spoken.length, "i");
    for (const room of spoken) record(packet, room, room.lines.filter((line) => line.id === id).slice(-60));
    return packet;
  },
  GetRoomVisits: ([id]) => {
    const list = (visits.get(String(id)) ?? []).slice(-30).reverse();
    const packet = Packet.of("in", "RoomVisits");
    packet.append(id, "i").append(list[0]?.name ?? ext.game.room?.user(id)?.name ?? `User ${id}`, "s").append(list.length, "i");
    for (const visit of list) {
      const at = new Date(visit.time);
      packet.append(visit.room, "i").append(rooms.get(String(visit.room))?.name ?? `Room ${visit.room}`, "s").append(at.getHours(), "i").append(at.getMinutes(), "i");
    }
    return packet;
  },
};

const lookups = new Map();
const answered = new Map();
ext.packets.intercept("in", "ExtendedProfile", (message) => {
  const data = message.values.data;
  const done = answered.get(data?.userId);
  if (!done) return;
  message.block();
  done(data);
});
const profileOf = (id) => {
  if (!lookups.has(id))
    lookups.set(id, new Promise((done) => {
      answered.set(id, done);
      ext.packets.send("GetExtendedProfile", id, false);
      ext.setTimeout(() => done(null), 5000);
    }).then((data) => {
      lookups.delete(id);
      answered.delete(id);
      return data;
    }));
  return lookups.get(id);
};

const userInfo = async (id) => {
  const seen = ext.game.room?.users.find((user) => user.id === id);
  const profile = await profileOf(id);
  const created = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(profile?.creationDate ?? "");
  const age = created ? Math.max(0, Math.round((Date.now() - new Date(+created[3], created[2] - 1, +created[1]).getTime()) / 60000)) : 0;
  const packet = Packet.of("in", "ModeratorUserInfo");
  packet.append(id, "i").append(profile?.userName ?? seen?.name ?? `User ${id}`, "s").append(profile?.figure ?? seen?.figure ?? "", "s");
  packet.append(age, "i").append(Math.round((profile?.lastAccessSinceInSeconds ?? 0) / 60), "i").append(Boolean(seen) || profile?.onlineStatus > 0, "b");
  for (let at = 0; at < 5; at++) packet.append(0, "i");
  packet.append("", "s").append("", "s").append(0, "i").append(0, "i").append("", "s").append("", "s");
  return packet;
};

const classify = () => {
  const packet = Packet.of("in", "UserClassification");
  const users = ext.game.room?.users ?? [];
  packet.append(users.length, "i");
  for (const user of users) packet.append(user.id, "i").append(user.name, "s").append(user.kind, "s");
  return packet;
};
const reply = (packet) => ext.setTimeout(() => ext.packets.inject(packet), ANSWER_DELAY);
const answers = {
  ...Object.fromEntries(Object.entries(answer).map(([name, make]) => [name, (args) => reply(make(args))])),
  RoomUsersClassification: () => reply(classify()),
  GetModeratorUserInfo: ([id]) => userInfo(id).then((packet) => ext.packets.inject(packet)).catch((error) => ext.fail(error, "moderator user info")),
  PeerUsersClassification: () => {},
};
const ALLOWED = new Set([...Object.keys(answers), "VisitUser"]);
const QUIET = new Set(["ModToolPreferences"]);
const nameOf = (composer) => String(composer?.constructor?.name ?? "").replace(/(Message)?Composer$/, "");

ext.packets.intercept("out", Object.keys(answers), (message) => {
  message.block();
  answers[message.name](message.args ?? []);
});

const guarded = new WeakMap();
const guard = (connection) => {
  if (!connection || typeof connection != "object") return connection;
  if (!guarded.has(connection))
    guarded.set(connection, new Proxy(connection, {
      get(target, key) {
        if (key === "send") return (composer) => {
          const name = nameOf(composer);
          if (ALLOWED.has(name)) return target.send(composer);
          if (!QUIET.has(name)) ext.ui.toast(`${name || "A moderator message"} stays in the client: moderator actions are not sent to the hotel.`);
          return false;
        };
        const value = Reflect.get(target, key, target);
        return typeof value == "function" ? value.bind(target) : value;
      },
    }));
  return guarded.get(connection);
};
ext.wrap("ModerationManager", "connection", function (next) {
  return guard(next());
});

const raise = () => {
  const data = session();
  if (!data) return false;
  own ??= data._securityLevel;
  ownTop ??= data._topSecurityLevel;
  data._securityLevel = Math.max(data._securityLevel, MODERATOR);
  data._topSecurityLevel = Math.max(data._topSecurityLevel, MODERATOR);
  ext.packets.inject("{in:ModeratorInit}{i:0}{i:0}{i:0}{b:true}{b:true}{b:true}{b:true}{b:true}{b:true}{b:true}{i:0}");
  return true;
};

ext.packets.intercept("in", "UserRights", (message) => {
  own = message.values.securityLevel;
  message.replace({ securityLevel: Math.max(own, MODERATOR) });
});
ext.game.on("login", () => ext.setTimeout(raise, 1500));
if (ext.game.me) raise();
ext.ui.command(":mod", raise);
ext.own(() => {
  save();
  const data = session();
  if (data && own != null) data._securityLevel = own;
  if (data && ownTop != null) data._topSecurityLevel = ownTop;
});
