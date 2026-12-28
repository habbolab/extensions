const ext = oc.extension();

// A badge set is an achievement: one badge for every level.
const setsOf = (achievements = []) =>
  achievements
    .filter((each) => each.levelCount > 0 && each.code && each.category !== "invisible")
    .map(({ code, category, level, levelCount, finalLevel }) => ({ code, category, of: levelCount, have: finalLevel ? levelCount : Math.max(0, Math.min(levelCount, level - 1)) }));

const badges = ext.state({ sets: null, busy: false });
ext.packets.intercept("in", "Achievements", ({ values }) => (badges.sets = setsOf(values.achievements)));
let asked = false;
const readBadges = async () => {
  if (badges.busy) return;
  asked = true;
  badges.busy = true;
  try {
    await ext.packets.request("GetAchievements", [], "Achievements", { timeout: 8000 });
  } catch {
    ext.ui.toast("Your badges did not come");
  } finally {
    badges.busy = false;
  }
};
const wantBadges = () => !asked && ext.game.me?.id > 0 && readBadges();

ext.parts = { ...ext.parts, setsOf, badges, readBadges, wantBadges };
