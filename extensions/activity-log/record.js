const ext = oc.extension();
const { store, pointsOf } = ext.parts;

const KICKED = 4008;
const REFUSED = { 1: "The room is full", 2: "The room is closed", 3: "The queue failed", 4: "Banned from the room", 5: "Blocked" };
const ACTIONS = { 1: "Waves", 2: "Blows a kiss", 3: "Laughs", 4: "Cries", 6: "Jumps", 7: "Gives respect" };
const DANCES = ["", "Dance", "Pogo Mogo", "Duck Funk", "The Rollie"];
const RECEIVED = { 1: "furni", 2: "rented furni", 3: "pets", 5: "bots", 6: "games", 7: "collectibles" };
const RIGHTS = ["No rights", "Rights", "Group rights", "Group admin", "Room owner", "Staff"];
const MINUTE = 60_000;
const SETTLE = 3000;
const NAMES = 50;

const state = ext.state({ on: true, off: ext.parts.QUIET, alerts: [] }, { persist: true });
const here = { room: null, since: 0, people: new Map() };
const friends = new Map();
const furniNames = new Map();
const waiting = [];
let trade = null;
let entry = null;
let whispered = null;
let session = null;

const me = () => store.account?.user;
const texts = () => ext.ui.windowManager?.localization;
const hotelText = (key, fallback) => texts()?.getLocalization?.(key, "") || fallback;
const badgeName = (code) => {
  const name = texts()?.getBadgeName?.(code);
  return name && !name.startsWith("badge_name_") ? name : code;
};
// People, rooms and days are only kept while recording.
const recording = () => state.on && store.account;
const isMe = (user) => user?.kind === "user" && user.id === me();
const keyOf = (user) => `${user.kind ?? "user"}:${user.id}`;
const push = (list, value) => [value, ...(list ?? []).filter((each) => each !== value)].slice(0, NAMES);

// Keeps what is known of somebody, with what it was before.
function know(user, at = Date.now()) {
  const id = keyOf(user);
  const person = store.touch("people", id, { name: user.name, kind: user.kind ?? "user", first: at, visits: 0, chats: 0, messages: 0, time: 0, rooms: {} });
  person.last = at;
  for (const key of ["name", "figure", "motto"]) {
    const value = user[key];
    if (value == null || value === person[key]) continue;
    if (person[key]) person[`${key}s`] = push(person[`${key}s`], person[key]);
    person[key] = value;
  }
  for (const key of ["gender", "group", "score", "owner", "online", "friend"]) if (user[key] != null) person[key] = user[key];
  return person;
}

const SAID = ["chat", "shout", "whisper", "message", "invite"];
const SHOWS_UP = ["here", "join", "online"];
const alertFor = ({ type, name, text, own }) => {
  if (own) return undefined;
  const has = (value, word) => value?.toLowerCase().includes(word.toLowerCase());
  return state.alerts.find((alert) => (alert.kind === "person" ? SHOWS_UP.includes(type) && name?.toLowerCase() === alert.text.toLowerCase() : SAID.includes(type) && has(text, alert.text)));
};

function log(type, { user, name, text = "", at = Date.now(), room = here.room, ...more } = {}) {
  if (!state.on || state.off.includes(type)) return;
  const event = { at, type, text: String(text), ...more };
  if (room) event.room = room;
  if (user) event.who = keyOf(user);
  if (user?.name || name) event.name = user?.name || name;
  if (!store.account) return void waiting.push(event);
  const alert = alertFor(event);
  if (alert) event.alert = alert.text;
  store.add(event);
  if (alert && ext.settings.toasts) ext.ui.toast(`${event.name ?? "Somebody"}: ${SAID.includes(type) ? event.text : ext.parts.labelOf(type)}`, { title: "Activity log" });
}

async function start({ id, name, figure }) {
  if (id == null || !name || session === id) return;
  session = id;
  const server = String(oc.session?.server ?? "");
  await store.use({ id: `${server}:${id}`, user: id, server, name, figure });
  for (const [friend, data] of friends) meetFriend({ id: friend, ...data });
  for (const event of waiting.splice(0)) store.add(event);
  store.trim(ext.settings).catch((error) => ext.fail(error, "removing old events"));
}
const listen = (names, action) => ext.packets.intercept("in", names, (message) => action(message.values, message));
listen("UserObject", (values) => void start(values).catch((error) => ext.fail(error, "opening the account")));

ext.on("connect", () => log("connect", { room: null }));
ext.on("disconnect", ({ code, reason }) => {
  leaveRoom();
  log("disconnect", { room: null, text: reason || (code ? `Code ${code}` : "") });
});

// Rooms

function leaveRoom() {
  if (!here.room) return;
  const now = Date.now();
  for (const user of here.people.values()) away(user, now);
  const room = recording() && store.touch("rooms", here.room, {});
  if (room) room.time = (room.time ?? 0) + now - here.since;
  log("exit", { data: { time: now - here.since } });
  Object.assign(here, { room: null, people: new Map() });
}
function away(user, now) {
  if (isMe(user) || !recording()) return;
  const person = store.touch("people", keyOf(user), {});
  person.time = (person.time ?? 0) + now - user.since;
  person.last = now;
}

ext.game.on("roomEnter", ({ id }) => {
  if (here.room === id) return;
  leaveRoom();
  Object.assign(here, { room: id, since: Date.now(), people: new Map() });
  entry = null;
  if (recording()) {
    const room = store.touch("rooms", id, { first: Date.now(), visits: 0, time: 0 });
    room.visits++;
    room.last = Date.now();
  }
  log("enter");
});
ext.game.on("roomLeave", leaveRoom);

listen("GetGuestRoomResult", ({ data }) => {
  if (!data?.flatId || !recording() || (data.flatId !== here.room && !store.room(data.flatId))) return;
  const room = store.touch("rooms", data.flatId, { first: Date.now(), visits: 0, time: 0 });
  if (room.name && room.name !== data.roomName) {
    room.names = push(room.names, room.name);
    log("renamed", { text: `${room.name} is now ${data.roomName}`, room: data.flatId });
  }
  Object.assign(room, { name: data.roomName, owner: data.ownerName, about: data.description, group: data.groupName || undefined, most: data.maxUserCount });
});
listen("GenericError", ({ errorCode }) => errorCode === KICKED && log("kick"));
listen("CantConnect", ({ reason }) => log("refused", { text: REFUSED[reason] ?? "" }));
listen("FlatAccessDenied", ({ flatId, userName }) => !userName && log("refused", { text: "Nobody opened the door", room: flatId }));
listen("Doorbell", ({ userName }) => userName && log("doorbell", { name: userName }));
listen("PollOffer", ({ headline, summary }) => log("poll", { text: headline || summary }));
listen(["YouAreController", "YouAreNotController"], (values, { name }) => {
  if (Date.now() - here.since > SETTLE) log("rights", { text: name === "YouAreController" ? (RIGHTS[values.roomControllerLevel] ?? "Rights") : RIGHTS[0] });
});

// People

ext.game.on("userJoin", ({ user, message }) => {
  // Who comes with the first list was there already; the list ends with the player itself in it.
  if (entry === null) entry = message;
  const first = entry === message;
  const known = here.people.get(user.index);
  here.people.set(user.index, { ...user, since: known?.since ?? Date.now() });
  if (known?.id === user.id || !recording()) return;
  const person = know({ ...user, score: scoreOf(message, user) });
  if (isMe(user)) return;
  person.visits++;
  if (here.room) person.rooms[here.room] = (person.rooms[here.room] ?? 0) + 1;
  log(first ? "here" : "join", { user, text: user.motto ?? "" });
});
const scoreOf = ({ values }, user) => {
  for (let at = 0; at < (values.getUserCount?.() ?? 0); at++) if (values.getUser(at)?.roomIndex === user.index) return values.getUser(at).achievementScore;
  return undefined;
};
ext.game.on("userLeave", ({ index }) => {
  const user = here.people.get(index);
  here.people.delete(index);
  if (!user || isMe(user)) return;
  const now = Date.now();
  away(user, now);
  log("leave", { user, data: { time: now - user.since } });
});

listen("UserChange", ({ id, figure, customInfo, achievementScore }) => {
  const user = here.people.get(id);
  if (!user || !store.account) return;
  const before = { ...user };
  Object.assign(user, { figure, motto: customInfo });
  if (recording()) know({ ...user, score: achievementScore });
  if (before.figure !== figure) log("look", { user, own: isMe(user), data: { figure, before: before.figure } });
  if (before.motto !== customInfo) log("motto", { user, own: isMe(user), text: customInfo, data: { before: before.motto } });
});
listen("UserNameChanged", ({ webId, id, newName }) => {
  const user = here.people.get(id) ?? { kind: "user", id: webId, name: store.person(`user:${webId}`)?.name };
  const before = user.name;
  user.name = newName;
  if (recording()) know(user);
  log("name", { user, text: `Was ${before ?? "somebody else"}`, own: isMe(user) });
});
listen("RespectNotification", ({ userId, respectTotal }) => {
  const user = [...here.people.values()].find((each) => each.id === userId && each.kind === "user");
  log("respect", { user, text: `${respectTotal} in all`, own: userId === me() });
});

const act = (name, type, textOf) =>
  listen(name, (values) => {
    const user = here.people.get(values.userId);
    const text = textOf(values);
    if (user && text) log(type, { user, text, own: isMe(user) });
  });
act("Dance", "dance", ({ danceStyle }) => danceStyle > 0 && (DANCES[danceStyle] ?? `Dance ${danceStyle}`));
act("Expression", "action", ({ expressionType }) => ACTIONS[expressionType]);
act("CarryObject", "carry", ({ itemType }) => itemType > 0 && hotelText(`handitem${itemType}`, `Item ${itemType}`));
act("AvatarEffect", "effect", ({ effectId }) => effectId > 0 && hotelText(`fx_${effectId}`, `Effect ${effectId}`));
act("Sleep", "idle", ({ sleeping }) => (sleeping ? "Fell asleep" : "Woke up"));

// Chat

ext.packets.intercept("out", "Whisper", ({ values }) => (whispered = values.recipientName));
ext.game.on("message", ({ type, user, text, message }) => {
  const known = here.people.get(message.values.userId) ?? user;
  const own = isMe(known);
  if (known && recording() && !own) know(known).chats++;
  const to = type === "whisper" && own ? whispered : undefined;
  log(type, { user: known, text, own, data: to && { to } });
});

// Friends

function meetFriend({ id, name, figure, motto, online }) {
  if (!recording()) return;
  const user = { kind: "user", id, name };
  const known = store.person(keyOf(user));
  // What changed since the last time this friend was seen, also while the client was closed.
  if (known?.friend) {
    if (known.name && known.name !== name) log("name", { user, text: `Was ${known.name}`, room: null });
    if (known.motto != null && motto != null && known.motto !== motto) log("motto", { user, text: motto, data: { before: known.motto }, room: null });
    if (known.figure && figure && known.figure !== figure) log("look", { user, data: { figure, before: known.figure }, room: null });
  }
  const last = known?.last;
  const person = know({ ...user, figure: figure || undefined, motto, online, friend: true });
  if (!online && last) person.last = last;
}
const remember = ({ id, name, figure, motto, online }) => {
  const data = { name, figure, motto, online };
  friends.set(id, data);
  meetFriend({ id, ...data });
};
listen("FriendListFragment", ({ friendFragment }) => friendFragment.forEach(remember));
listen("FriendListUpdate", ({ addedFriends, updatedFriends, removedFriendIds }) => {
  for (const friend of addedFriends) {
    const isNew = !friends.has(friend.id);
    remember(friend);
    if (isNew) log("friend", { user: { kind: "user", id: friend.id, name: friend.name }, room: null });
  }
  for (const friend of updatedFriends) {
    const before = friends.get(friend.id);
    remember(friend);
    if (before && before.online !== friend.online) log(friend.online ? "online" : "offline", { user: { kind: "user", id: friend.id, name: friend.name }, room: null });
  }
  for (const id of removedFriendIds) {
    const user = { kind: "user", id, name: friends.get(id)?.name };
    friends.delete(id);
    if (store.account && store.person(keyOf(user))) store.touch("people", keyOf(user), {}).friend = false;
    log("unfriend", { user, room: null });
  }
});
listen("NewFriendRequest", ({ req }) => req && log("request", { user: { kind: "user", id: req.requesterUserId, name: req.requesterName }, room: null }));
listen("RoomInvite", ({ senderId, messageText }) => {
  log("invite", { user: { kind: "user", id: senderId, name: friends.get(senderId)?.name }, text: messageText, room: null });
});

async function message({ chatId, senderId, senderName, senderFigure, text, secondsSinceSent = 0, messageId }) {
  if (!text || !recording()) return;
  const key = messageId ? `message:${messageId}` : undefined;
  if (key && (await store.has(key))) return;
  const own = senderId === me();
  const user = own ? { kind: "user", id: chatId, name: friends.get(chatId)?.name } : { kind: "user", id: senderId, name: senderName };
  // A chat with a number below zero is one of a group.
  if (chatId > 0 || !own) know({ ...user, figure: own ? undefined : senderFigure }).messages++;
  log("message", { user: own && chatId < 0 ? undefined : user, text, own, room: null, at: Date.now() - secondsSinceSent * 1000, key, peer: chatId });
}
// One after the other, so the same message can not slip in twice.
let messages = Promise.resolve();
const inTurn = (work) => (messages = messages.then(work).catch((error) => ext.fail(error, "a message")));
listen("NewConsole", ({ chatId, senderId, senderName, senderFigure, messageText, secondsSinceSent, messageId }) =>
  inTurn(() => message({ chatId, senderId, senderName, senderFigure, text: messageText, secondsSinceSent, messageId })),
);
listen("ConsoleMessageHistory", ({ chatId, historyFragment }) => {
  const old = historyFragment.map(({ senderId, senderName, senderFigure, message: text, secondsSinceSent, messageId }) => ({ chatId, senderId, senderName, senderFigure, text, secondsSinceSent, messageId }));
  inTurn(async () => {
    for (const each of old) await message(each);
  });
});

// Furni

const nameOfFurni = (type, wall) => {
  const data = ext.game.engine?.sessionDataManager;
  const item = wall ? data?.getWallItemData?.(type) : data?.getFloorItemData?.(type);
  return item?.localizedName || item?.name || `${wall ? "wall item" : "furni"} ${type}`;
};
const byId = (id) => [...here.people.values()].find((user) => user.id === id && user.kind === "user") ?? (id > 0 ? { kind: "user", id, name: store.person(`user:${id}`)?.name } : undefined);
const placed = (item) => ({ user: byId(item.ownerId) ?? undefined, name: item.owner, own: item.ownerId === me() });

ext.game.on("furniAdd", ({ item }) => item && log("place", { ...placed(item), text: item.name || item.className, data: { item: item.id, x: item.x, y: item.y } }));
ext.game.on("furniMove", ({ item }) => item && log("move", { text: item.name || item.className, data: { item: item.id, x: item.x, y: item.y } }));
listen("ItemAdd", ({ data }) => data && log("place", { ...placed({ ownerId: data.ownerId, owner: data.ownerName }), text: nameOfFurni(data.type, true), data: { item: data.id } }));
const removed = (id, pickerId) => {
  const item = ext.game.room?.item(id);
  if (item) log("pickup", { user: byId(pickerId), text: item.name || item.className, own: pickerId === me(), data: { item: id, owner: item.owner } });
};
listen("ObjectRemove", ({ id, pickerId, isExpired }) => !isExpired && removed(id, pickerId));
listen("ItemRemove", ({ itemId, pickerId }) => removed(itemId, pickerId));
listen("DiceValue", ({ id, value }) => value > 0 && log("dice", { text: `${value}`, data: { item: id } }));

// Trades

const itemsOf = (list) => {
  const count = new Map();
  for (const item of list ?? []) {
    const name = nameOfFurni(item.itemTypeId, item.itemType === "I");
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  return [...count].map(([name, many]) => (many > 1 ? `${many} ${name}` : name));
};
const offer = (items, credits) => [...items, ...(credits ? [`${credits} credits in furni`] : [])].join(", ") || "nothing";
listen("TradingOpen", ({ userID, otherUserID }) => {
  const id = userID === me() ? otherUserID : userID;
  trade = { user: byId(id), mine: "nothing", theirs: "nothing" };
  log("trade", { user: trade.user });
});
listen("TradingItemList", (values) => {
  if (!trade) return;
  const first = offer(itemsOf(values.firstUserItemArray), values.firstUserNumCredits);
  const second = offer(itemsOf(values.secondUserItemArray), values.secondUserNumCredits);
  [trade.mine, trade.theirs] = values.firstUserID === me() ? [first, second] : [second, first];
});
const endTrade = (type) => {
  if (!trade) return;
  const { user, mine, theirs } = trade;
  trade = null;
  log(type, { user, text: `Gave ${mine}, got ${theirs}`, data: { mine, theirs } });
};
listen("TradingCompleted", () => endTrade("traded"));
listen("TradingClose", () => endTrade("untraded"));

// Money and things

function balance(name, now) {
  if (!store.account || !Number.isFinite(now)) return;
  const { balances } = store.account;
  const before = balances[name];
  balances[name] = now;
  if (before == null || before === now) return;
  const change = now - before;
  log("balance", { text: `${change > 0 ? "+" : ""}${change} ${name}, now ${now}`, data: { name, change, now }, room: null });
  if (!recording()) return;
  const day = store.touch("days", ext.parts.dateOf(Date.now()), {});
  if (day.balance) day.balance[name] = (day.balance[name] ?? 0) + change;
}
listen("CreditBalance", (values) => balance("credits", Number(values.balance)));
listen("ActivityPoints", ({ points }) => points.forEach((amount, type) => balance(pointsOf(type), amount)));
listen("HabboActivityPointNotification", ({ amount, type }) => balance(pointsOf(type), amount));
listen("SilverBalance", ({ silverBalance }) => balance("silver", silverBalance));
listen("EmeraldBalance", ({ emeraldBalance }) => balance("emeralds", emeraldBalance));

listen("PurchaseOK", ({ offer: bought }) => {
  if (!bought) return;
  const [product] = bought.products ?? [];
  const name = product?.furniClassId > 0 ? nameOfFurni(product.furniClassId, product.productType === "i") : bought.localizationId;
  const price = [bought.priceInCredits && `${bought.priceInCredits} credits`, bought.priceInActivityPoints && `${bought.priceInActivityPoints} ${pointsOf(bought.activityPointType)}`];
  log("buy", { text: `${name} for ${price.filter(Boolean).join(" and ") || "nothing"}`, room: null });
});
listen("MarketplaceMakeOfferResult", ({ result }) => result === 1 && log("market", { text: "Put something up for sale", room: null }));
listen("MarketplaceBuyOfferResult", ({ result }) => result === 1 && log("market", { text: "Bought an offer", room: null }));

listen("FurniListAddOrUpdate", (values) => {
  for (const item of values.getFurni?.() ?? []) furniNames.set(item.itemId, nameOfFurni(item.itemTypeId, item.isWallItem));
  for (const id of [...furniNames.keys()].slice(0, -NAMES * 10)) furniNames.delete(id);
});
listen("UnseenItems", (values) => {
  const news = (values.getCategories?.() ?? []).filter((category) => RECEIVED[category]).map((category) => [category, [...values.getItemsByCategory(category)]]);
  // The names of the furni can come just after this.
  ext.setTimeout(() => {
    for (const [category, ids] of news) {
      const names = ids.map((id) => furniNames.get(id)).filter(Boolean);
      if (ids.length) log("item", { text: names.length ? names.join(", ") : `${ids.length} ${RECEIVED[category]}`, room: null });
    }
  }, SETTLE / 2);
});
listen("BadgeReceived", ({ badgeCode }) => log("badge", { text: badgeName(badgeCode), data: { badge: badgeCode }, room: null }));
listen("HabboAchievementNotification", ({ data }) => data && log("achievement", { text: `${badgeName(data.badgeCode)}, ${data.points} points`, data: { badge: data.badgeCode }, room: null }));

// The hotel

listen(["HabboBroadcast", "ModeratorCaution", "UserBanned"], (values) => log("alert", { text: values.messageText ?? values.message, room: null }));
listen("MOTDNotification", ({ messages: lines }) => log("alert", { text: lines.join("\n"), room: null }));
const notes = [];
listen("NotificationDialog", ({ type, parameters }) => notes.some((take) => take({ type, parameters })) || log("alert", { text: parameters?.getValue?.("message") || parameters?.getValue?.("title") || type, room: null }));
listen(["FloodControl", "RemainingMutePeriod"], (values) => log("mute", { text: `${values.seconds ?? values.secondsRemaining} seconds` }));

ext.setInterval(() => {
  if (!recording() || !ext.game.me?.id) return;
  const day = store.touch("days", ext.parts.dateOf(Date.now()), { hours: Array(24).fill(0), types: {}, online: 0, balance: {} });
  day.online += MINUTE;
}, MINUTE);
ext.setInterval(() => store.trim(ext.settings), 30 * MINUTE);

// Switched on while playing: the player and the room are there already.
ext.setTimeout(() => {
  if (!ext.game.me?.id || store.account) return;
  start(ext.game.me).then(() => {
    const { room } = ext.game;
    if (!room || here.room) return;
    Object.assign(here, { room: room.id, since: Date.now() });
    for (const user of room.users) {
      here.people.set(user.index, { ...user, since: Date.now() });
      if (!isMe(user) && recording()) know(user);
    }
    entry = {};
    log("enter");
  });
}, 0);

ext.parts.record = { state, log, listen, know, here, nameOfFurni, notes, me: () => store.account && { kind: "user", id: me(), name: store.account.name } };
