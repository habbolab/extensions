const ext = oc.extension();
const { settings } = ext;

ext.game.on("userJoin", ({ user }) => {
  if (!settings.on || user.id === ext.game.me?.id) return;
  const text = String(settings.greeting).replaceAll("{name}", user.name);
  ext.setTimeout(() => {
    if (settings.mode === "chat") ext.game.say(text);
    else ext.game.whisper(user.name, text);
  }, Number(settings.delay) * 1000);
});
