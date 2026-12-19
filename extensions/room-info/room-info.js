const ext = oc.extension();
const state = ext.state({ picked: null, message: "" });
const info = ext.state({ room: {}, guest: null, categories: null });
const DOORS = { 0: "Open", 1: "Doorbell", 2: "Password", 3: "Invisible", 4: "New users only", 6: "Frozen", 7: "Friends only" };
const TRADES = { 0: "Not allowed", 1: "With rights only", 2: "Allowed" };
const WHO = { 0: "Owner only", 1: "Users with rights", 2: "Everyone", 4: "Group admins", 5: "Group admins and rights" };
const FLOOD = { 0: "Strict", 1: "Normal", 2: "Loose" };
const RIGHTS = { 0: "None", 1: "Rights", 2: "Group rights", 3: "Group admin", 4: "Owner", 5: "Moderator" };
const WIRED = /^(?:wf_|test_)(?:proto_|ltdproto_|test_)?(?:trg|cnd|act|slc|xtra|var)(?:_|$)/;
let asked = null;

const current = () => ext.game.room;
const guest = () => (info.guest && info.guest.id === current()?.id ? info.guest : null);
const known = () => (current() && info.room.id === current().id ? info.room : {});
const people = (kind) => (current()?.users ?? []).filter((user) => user.kind === kind);
const picked = () => people("user").find((user) => user.index === state.picked?.index) ?? null;
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
const or = (value, fallback = "Not known") => (value === "" || value == null ? fallback : String(value));
const learn = (changes) => (info.room = { ...info.room, ...changes });

ext.packets.intercept("in", "UserFlatCats", (message) => {
  info.categories = Object.fromEntries((message.values.nodes ?? []).map((node) => [node.nodeId, node.visibleName ?? node.nodeName]));
});
ext.packets.intercept("in", "RoomReady", (message) => {
  info.room = { id: message.values.roomId, model: message.values.roomType };
  if (!info.categories) ext.packets.send("GetUserFlatCats");
});
ext.packets.intercept("in", "RoomProperty", (message) => {
  const { floorType: floor, wallType: wall, landscapeType: landscape } = message.values;
  learn(Object.fromEntries(Object.entries({ floor, wall, landscape }).filter(([, value]) => value)));
});
ext.packets.intercept("in", "FloorHeightMap", (message) => {
  const tiles = String(message.values.text ?? "").split(/\r\n?|\n/).join("").replace(/x/gi, "").length;
  learn({ width: message.values.width, height: message.values.height, tiles });
});
ext.packets.intercept("in", "RoomVisualizationSettings", (message) => {
  const { wallsHidden, wallThicknessMultiplier, floorThicknessMultiplier } = message.values;
  learn({ wallsHidden, walls: wallThicknessMultiplier, floors: floorThicknessMultiplier });
});
ext.packets.intercept("in", "RoomRating", (message) => learn({ rating: message.values.rating }));
ext.packets.intercept("in", "RoomEvent", (message) => {
  const data = message.values.data;
  learn({ event: data && data.adId >= 0 && data.eventName ? { name: data.eventName, by: data.ownerAvatarName, ends: data.expirationDate } : null });
});
ext.packets.intercept("in", "RoomEventCancel", () => learn({ event: null }));
ext.packets.intercept("in", "GetGuestRoomResult", (message) => {
  const { data, staffPick, roomModerationSettings: moderation, chatSettings } = message.values;
  if (!data?.flatId || (data.flatId !== current()?.id && data.flatId !== info.room.id)) return;
  info.guest = {
    id: data.flatId,
    name: data.roomName,
    owner: data.ownerName,
    door: data.doorMode,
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
  };
});

const ask = () => {
  const id = current()?.id;
  if (!id || guest() || asked === id) return;
  asked = id;
  ext.packets.send("GetGuestRoom", id, false, false);
};
ext.game.on("roomEnter", () => {
  asked = null;
  state.picked = null;
});
ext.game.watch(() => view.isOpen && ask());

const event = () => {
  const { event } = known();
  if (!event) return "No event";
  return [event.name, event.by && `by ${event.by}`, event.ends instanceof Date && `until ${event.ends.toTimeString().slice(0, 5)}`].filter(Boolean).join(", ");
};
const look = () => {
  const room = known();
  return [room.floor && `floor ${room.floor}`, room.wall && `wall ${room.wall}`, room.landscape && `landscape ${room.landscape}`].filter(Boolean).join(", ") || "Not known";
};
const furni = () => {
  const items = current()?.furni ?? [];
  return `${items.length} on the floor, ${current()?.wallItems.length ?? 0} on the walls, ${items.filter((item) => WIRED.test(item.className ?? "")).length} wired`;
};
const rights = () => {
  const here = current();
  return here ? `${RIGHTS[here.controllerLevel] ?? here.controllerLevel}${here.isOwner ? ", you own it" : ""}` : "-";
};

const view = ext.ui.window({ title: "Room info", width: 460, watch: [state, info, ext.game], onOpen: ask, command: ":roominfo", menu: true }, (ui) => {
  const fact = (label, read) => ui.field(label, read, { labelWidth: 96 });
  return [
    ui.tabs({
      Room: [
        ui.text(() => guest()?.name ?? (current() ? `Room ${current().id}` : "Go into a room first."), { bold: true, size: 14 }),
        ui.text(() => or(guest()?.description, "No description"), { lines: 2 }),
        ui.section(
          "About",
          fact("Owner", () => or(guest()?.owner)),
          fact("Room id", () => or(current()?.id, "-")),
          fact("Category", () => or(info.categories?.[guest()?.category] ?? (guest()?.category || ""))),
          fact("Tags", () => (guest()?.tags.length ? guest().tags.join(", ") : "No tags")),
          fact("Group", () => or(guest()?.group, "No group")),
          fact("Event", event),
        ),
        ui.section(
          "Access",
          fact("Door", () => or(DOORS[guest()?.door])),
          fact("Visitors", () => `${people("user").length} here${guest() ? `, room for ${guest().max}` : ""}`),
          fact("Trading", () => or(TRADES[guest()?.trade])),
          fact("Pets", () => (guest() ? (guest().pets ? "Allowed" : "Not allowed") : "Not known")),
          fact("Likes", () => (guest() ? `${guest().score} likes${guest().staffPick ? ", staff pick" : ""}` : or(known().rating))),
          fact("Your rights", rights),
        ),
      ],
      Build: [
        ui.section(
          "Layout",
          fact("Model", () => or(known().model)),
          fact("Size", () => (known().width ? `${known().width} x ${known().height}, ${known().tiles} tiles` : "Not known")),
          fact("Decoration", look),
          fact("Walls", () => (known().walls ? (known().wallsHidden ? "Hidden" : "Shown") : "Not known")),
          fact("Thickness", () => (known().walls ? `Walls ${known().walls}x, floor ${known().floors}x` : "Not known")),
          fact("Furni", furni),
          fact("In the room", () => `${count(people("user").length, "user")}, ${count(people("pet").length, "pet")}, ${count(people("bot").length, "bot")}`),
        ),
        ui.section(
          "Moderation",
          fact("Who can mute", () => or(WHO[guest()?.mute])),
          fact("Who can kick", () => or(WHO[guest()?.kick])),
          fact("Who can ban", () => or(WHO[guest()?.ban])),
          fact("Chat flood", () => or(FLOOD[guest()?.flood])),
        ),
      ],
      People: [
        ui.row(
          ui.table({
            height: 236,
            columns: [{ label: "Name", value: "name", width: 0.6 }, { label: "Where", value: (user) => `${user.x}, ${user.y}`, width: 0.4 }],
            rows: () => people("user"),
            key: (user) => user.index,
            selected: state.ref("picked"),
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
            if (!user) return;
            ext.game.whisper(user.name, state.message.trim());
            state.message = "";
          }, { disabled: () => !picked() || !state.message.trim() }),
        ),
        ui.row(
          ui.button("Walk there", () => {
            const user = picked();
            if (user) ext.game.walk(user.x, user.y);
          }, { disabled: () => !picked() }),
          ui.copy("Copy names", () => people("user").map((user) => user.name).join("\n")),
        ),
      ],
    }),
  ];
});
