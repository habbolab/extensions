const ext = oc.extension();
const { ring } = ext.parts;

const EVENTS = {
  name: "Name or word said",
  whisper: "Whisper",
  message: "Private message",
  trade: "Trade request",
  online: "Friend online",
  doorbell: "Doorbell",
};
const FRESH = 60_000;
// Your own trade opens this soon after you asked for it.
const ASKED = 10_000;

// Whispers and messages start without a desktop note: the friend list can show those.
const settings = ext.state({ volume: 0.7, words: [], sounds: { name: "chime" }, notes: { name: true } }, { persist: true });
const permission = () => globalThis.Notification?.permission ?? "missing";
const isAway = () => document.hidden || !document.hasFocus();

function note(title, text) {
  if (permission() !== "granted") return;
  try {
    // The same tag as the friend list uses, so a note from both shows once.
    const shown = new Notification(title, { body: text, silent: true, tag: `openclient ${title}` });
    shown.onclick = ext.guard(() => {
      window.focus();
      shown.close();
    }, "a note");
  } catch {}
}
function happened(event, title, text) {
  ring(event, settings.sounds[event], settings.volume);
  if (settings.notes[event] && isAway()) note(title, text);
}

const literal = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A word counts when it is not part of a longer one.
const says = (text, words) => words.some((word) => word && new RegExp(`(?<![\\p{L}\\p{N}])${literal(word)}(?![\\p{L}\\p{N}])`, "iu").test(text));

ext.game.on("message", ({ type, user, text }) => {
  const me = ext.game.me;
  if (user?.kind !== "user" || user.id === me?.id) return;
  if (says(text, [me?.name, ...settings.words])) happened("name", user.name, text);
  else if (type === "whisper") happened("whisper", user.name, text);
});

const listen = (name, run) => ext.packets.intercept("in", name, ({ values }) => run(values));
listen("NewConsole", ({ chatId, senderId, senderName, messageText, secondsSinceSent }) => {
  // What was sent while you were gone comes at the login, all at once.
  if (chatId > 0 && senderId !== ext.game.me?.id && secondsSinceSent * 1000 < FRESH) happened("message", senderName, messageText || "Sent an icon");
});

let asked = 0;
ext.packets.intercept("out", "OpenTrading", () => (asked = Date.now()));
listen("TradingOpen", ({ userID, otherUserID }) => {
  if (Date.now() - asked < ASKED) return;
  const id = userID === ext.game.me?.id ? otherUserID : userID;
  const name = ext.game.room?.users.find((user) => user.kind === "user" && user.id === id)?.name ?? "Somebody";
  happened("trade", "Trade", `${name} wants to trade`);
});

listen("Doorbell", ({ userName }) => userName && happened("doorbell", "Doorbell", `${userName} is at the door`));

// The client's friend list still says who was online when an update comes in.
let friends = null;
const findFriends = () => {
  const List = oc.class("IIDHabboFriendList");
  if (!friends && List) ext.ui.windowManager?.context?.queueInterface(new List(), (_, list) => (friends = list));
};
listen("MessengerInit", findFriends);
ext.setTimeout(findFriends, 0);
listen("FriendListUpdate", ({ updatedFriends }) => {
  findFriends();
  const came = updatedFriends.filter(({ id, online }) => id > 0 && online && friends?.getFriend(id)?.online === false).map(({ name }) => name);
  if (came.length) happened("online", "Friends", `${came.join(", ")} ${came.length > 1 ? "are" : "is"} online`);
});

ext.parts = { ...ext.parts, EVENTS, settings, permission, note, says };
