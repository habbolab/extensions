const ext = oc.extension();
const { settings } = ext;
const SETTLE = 3000;
const AGAIN_AFTER = 10 * 60 * 1000;
const GAP = 2000;

let entered = 0;
let next = 0;
const greeted = new Map();

ext.game.on("roomEnter", () => {
  entered = Date.now();
  next = 0;
  greeted.clear();
});
ext.game.on("userJoin", ({ user }) => {
  const now = Date.now();
  if (!settings.on || user.kind !== "user" || user.id === ext.game.me?.id || now - entered < SETTLE) return;
  if (now - (greeted.get(user.id) ?? -Infinity) < AGAIN_AFTER) return;
  greeted.set(user.id, now);
  const room = ext.game.room?.id;
  const text = String(settings.greeting).replaceAll("{name}", user.name);
  const at = Math.max(now + Math.max(0, Number(settings.delay) || 0) * 1000, next);
  next = at + GAP;
  ext.setTimeout(() => {
    if (!settings.on || ext.game.room?.id !== room || !ext.game.room?.users.some((other) => other.id === user.id)) return;
    // A name is not to become a command of the hotel.
    if (settings.mode === "chat" && text.startsWith(":") && !String(settings.greeting).startsWith(":")) return;
    if (settings.mode === "chat") ext.game.say(text);
    else ext.game.whisper(user.name, text);
  }, at - now);
});
