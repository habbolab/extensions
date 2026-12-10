const ext = oc.extension();
const state = ext.state({ picked: null, message: "" });
const DOORS = { 0: "Open", 1: "Doorbell", 2: "Password", 3: "Invisible", 4: "New users only", 6: "Frozen", 7: "Friends only" };
const TRADES = { 0: "Not allowed", 1: "With rights only", 2: "Allowed" };
const WHO = { 0: "Owner only", 1: "Users with rights", 2: "Everyone", 4: "Group admins", 5: "Group admins and rights" };
const FLOOD = { 0: "Strict", 1: "Normal", 2: "Loose" };
const RIGHTS = { 0: "None", 1: "Rights", 2: "Group rights", 3: "Group admin", 4: "Owner", 5: "Moderator" };
const WIRED = /^(?:wf_|test_)(?:proto_|ltdproto_|test_)?(?:trg|cnd|act|slc|xtra|var)(?:_|$)/;
const LABEL = 96;
const guests = new Map();
const categories = new Map();
let known = {};
let asked = null;

const current = () => ext.game.room;
const guest = () => guests.get(current()?.id) ?? null;
const people = (kind) => (current()?.users ?? []).filter((user) => user.kind === kind);
const picked = () => people("user").find((user) => user.index === state.picked) ?? null;
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
const or = (value, fallback = "Not known") => (value === "" || value == null ? fallback : String(value));

ext.packets.intercept("in", "UserFlatCats", (message) => {
  for (const node of message.values.nodes ?? []) categories.set(node.nodeId, node.visibleName ?? node.nodeName);
});
ext.packets.intercept("in", "RoomReady", (message) => {
  known = { id: message.values.roomId, model: message.values.roomType };
  if (!categories.size) ext.packets.send("GetUserFlatCats");
});
ext.packets.intercept("in", "RoomProperty", (message) => {
  const { floorType, wallType, landscapeType } = message.values;
  Object.assign(known, floorType ? { floor: floorType } : {}, wallType ? { wall: wallType } : {}, landscapeType ? { landscape: landscapeType } : {});
});
ext.packets.intercept("in", "FloorHeightMap", (message) => {
  const tiles = String(message.values.text ?? "").split(/\r\n?|\n/).join("").replace(/x/gi, "").length;
  Object.assign(known, { width: message.values.width, height: message.values.height, tiles });
});
ext.packets.intercept("in", "RoomVisualizationSettings", (message) => {
  const { wallsHidden, wallThicknessMultiplier, floorThicknessMultiplier } = message.values;
  Object.assign(known, { wallsHidden, walls: wallThicknessMultiplier, floors: floorThicknessMultiplier });
});
ext.packets.intercept("in", "RoomRating", (message) => Object.assign(known, { rating: message.values.rating }));
ext.packets.intercept("in", "RoomEvent", (message) => {
  const data = message.values.data;
  known.event = data && data.adId >= 0 && data.eventName ? { name: data.eventName, by: data.ownerAvatarName, ends: data.expirationDate } : null;
});
ext.packets.intercept("in", "RoomEventCancel", () => (known.event = null));
ext.packets.intercept("in", "GetGuestRoomResult", (message) => {
  const { data, staffPick, roomModerationSettings: moderation, chatSettings } = message.values;
  if (!data?.flatId) return;
  guests.set(data.flatId, {
    name: data.roomName,
    owner: data.ownerName,
    door: data.doorMode,
    users: data.userCount,
    max: data.maxUserCount,
    description: data.description,
    trade: data.tradeMode,
    score: data.score,
    category: data.categoryId,
    tags: [...(data.tags ?? [])],
    group: data.groupName,
    pets: data.allowPets,
    staffPick,
    mute: moderation?.whoCanMute,
    kick: moderation?.whoCanKick,
    ban: moderation?.whoCanBan,
    flood: chatSettings?.floodSensitivity,
  });
  if (guests.size > 30) guests.delete(guests.keys().next().value);
});

const ask = () => {
  const id = current()?.id;
  if (!id || guests.has(id) || asked === id) return;
  asked = id;
  ext.packets.send("GetGuestRoom", id, false, false);
};
ext.game.on("roomEnter", () => {
  asked = null;
  state.picked = null;
});

const facts = () => {
  const here = current();
  const data = guest();
  const room = here && known.id === here.id ? known : {};
  const furni = here?.furni ?? [];
  return {
    name: data?.name ?? (here ? `Room ${here.id}` : "Go into a room first."),
    owner: or(data?.owner),
    id: or(here?.id, "-"),
    category: or(categories.get(data?.category) ?? (data?.category || "")),
    description: or(data?.description, "No description"),
    tags: data?.tags.length ? data.tags.join(", ") : "No tags",
    group: or(data?.group, "No group"),
    event: room.event ? [room.event.name, room.event.by && `by ${room.event.by}`, room.event.ends instanceof Date && `until ${room.event.ends.toTimeString().slice(0, 5)}`].filter(Boolean).join(", ") : "No event",
    door: or(DOORS[data?.door]),
    users: data ? `${people("user").length} here, room for ${data.max}` : `${people("user").length} here`,
    trade: or(TRADES[data?.trade]),
    pets: data ? (data.pets ? "Allowed" : "Not allowed") : "Not known",
    score: data ? `${data.score} likes${data.staffPick ? ", staff pick" : ""}` : or(room.rating),
    rights: here ? `${RIGHTS[here.controllerLevel] ?? here.controllerLevel}${here.isOwner ? ", you own it" : ""}` : "-",
    model: or(room.model),
    size: room.width ? `${room.width} x ${room.height}, ${room.tiles} tiles` : "Not known",
    look: [room.floor && `floor ${room.floor}`, room.wall && `wall ${room.wall}`, room.landscape && `landscape ${room.landscape}`].filter(Boolean).join(", ") || "Not known",
    walls: room.walls ? (room.wallsHidden ? "Hidden" : "Shown") : "Not known",
    thickness: room.walls ? `Walls ${room.walls}x, floor ${room.floors}x` : "Not known",
    furni: `${furni.length} on the floor, ${here?.wallItems.length ?? 0} on the walls, ${furni.filter((item) => WIRED.test(item.className ?? "")).length} wired`,
    present: `${count(people("user").length, "user")}, ${count(people("pet").length, "pet")}, ${count(people("bot").length, "bot")}`,
    mute: or(WHO[data?.mute]),
    kick: or(WHO[data?.kick]),
    ban: or(WHO[data?.ban]),
    chat: or(FLOOD[data?.flood]),
  };
};
let shown = null;
let shownAt = 0;
const latest = () => {
  if (Date.now() - shownAt > 500) {
    ask();
    shown = facts();
    shownAt = Date.now();
  }
  return shown;
};

const view = ext.ui.window({ title: "Room info", width: 460, watch: state, refresh: 1000 }, (ui) => {
  const show = (key) => () => latest()[key];
  const fact = (label, key, options = {}) => ui.row(ui.text(label, { width: LABEL, color: "0x666666" }), ui.text(show(key), options));
  return [
    ui.tabs({
      Room: [
        ui.text(show("name"), { bold: true, size: 14 }),
        ui.text(show("description"), { lines: 2 }),
        ui.section(
          "About",
          fact("Owner", "owner"),
          fact("Room id", "id"),
          fact("Category", "category"),
          fact("Tags", "tags"),
          fact("Group", "group"),
          fact("Event", "event"),
        ),
        ui.section(
          "Access",
          fact("Door", "door"),
          fact("Visitors", "users"),
          fact("Trading", "trade"),
          fact("Pets", "pets"),
          fact("Likes", "score"),
          fact("Your rights", "rights"),
        ),
      ],
      Build: [
        ui.section(
          "Layout",
          fact("Model", "model"),
          fact("Size", "size"),
          fact("Decoration", "look"),
          fact("Walls", "walls"),
          fact("Thickness", "thickness"),
          fact("Furni", "furni"),
          fact("In the room", "present"),
        ),
        ui.section(
          "Moderation",
          fact("Who can mute", "mute"),
          fact("Who can kick", "kick"),
          fact("Who can ban", "ban"),
          fact("Chat flood", "chat"),
        ),
      ],
      People: [
        ui.row(
          ui.table({
            height: 236,
            columns: [["name", "Name", 0.6], ["where", "Where", 0.4]],
            rows: () => people("user"),
            key: (user) => `${user.index}:${user.x}:${user.y}`,
            format: (user, column) => (column === "where" ? `${user.x}, ${user.y}` : user.name),
            onSelect: (user) => (state.picked = user.index),
          }),
          ui.card([
            ui.card(ui.avatar(() => picked()?.figure ?? "", { height: 110 }), { padding: 24, edge: "0xffffffff" }),
            ui.text(() => picked()?.name ?? "Pick someone", { bold: true, align: "center" }),
            ui.text(() => picked()?.motto ?? "", { lines: 2, align: "center" }),
          ], { width: 132 }),
        ),
        ui.row(
          ui.input("Message", state.ref("message")),
          ui.button("Whisper", () => {
            const user = picked();
            if (!user || !state.message.trim()) return;
            ext.game.whisper(user.name, state.message.trim());
            state.message = "";
          }),
        ),
        ui.row(
          ui.button("Walk there", () => {
            const user = picked();
            if (user) ext.game.walk(user.x, user.y);
          }),
          ui.button("Copy names", () => navigator.clipboard?.writeText(people("user").map((user) => user.name).join("\n"))),
        ),
      ],
    }),
  ];
});

ext.ui.command(":roominfo", () => view.open());
ext.ui.menu("Room info", () => view.open());
