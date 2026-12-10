const ext = oc.extension();
const { settings } = ext;

let entered = 0;
ext.game.on("roomEnter", () => (entered = Date.now()));
ext.game.on("userJoin", ({ user }) => {
  if (!settings.on || user.kind !== "user" || user.id === ext.game.me?.id || Date.now() - entered < 3000) return;
  const text = String(settings.greeting).replaceAll("{name}", user.name);
  ext.setTimeout(() => {
    if (settings.mode === "chat") ext.game.say(text);
    else ext.game.whisper(user.name, text);
  }, Number(settings.delay) * 1000);
});
