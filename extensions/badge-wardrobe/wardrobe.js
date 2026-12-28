const ext = oc.extension();

const SLOTS = 5;
const SETS = 40;

// Your badges and the ones you wear, as the hotel tells them.
const state = ext.state({ codes: null, worn: null, busy: false, failed: false });
const me = () => ext.game.me?.id ?? 0;
const listen = (name, run) => ext.own(oc.onMessage(name, ext.guard(run, `reading ${name}`)));

// The client's own list of your badges. It only ever adds what you wear, so it is set right here.
let inventory = null;
const model = () => {
  if (!inventory) ext.ui.windowManager.queueInterface(new (oc.class("IIDHabboInventory"))(), (_, found) => (inventory = found));
  const badges = inventory?.badgesModel;
  return badges?.getBadges().length ? badges : null;
};
const dress = (badges, codes) => {
  for (const badge of [...badges.getBadges(1)]) badges.stopWearingBadge(badge);
  for (const code of codes) {
    const badge = badges.getBadge(code);
    if (badge) badges.startWearingBadge(badge);
  }
  badges.updateView();
};

let parts = new Map();
listen("Badges", (parser) => {
  if (parser.fragmentNo === 0) parts = new Map();
  parts.set(parser.fragmentNo, parser.currentFragment.getValues().map((badge) => badge.badgeCode));
  if (parts.size === parser.totalFragments) state.codes = [...parts.values()].flat();
});
const got = (code, gone = "") => {
  if (!state.codes) return;
  state.codes = [code, ...state.codes.filter((each) => each !== code && each !== gone)];
};
listen("BadgeReceived", (parser) => got(parser.badgeCode));
listen("HabboAchievementNotification", ({ data }) => got(data.badgeCode, data.removedBadgeCode));
listen("HabboUserBadges", (parser) => {
  if (parser.userId !== me()) return;
  state.worn = [...parser.selectedBadges].sort((a, b) => a.badgeIndex - b.badgeIndex).map((badge) => badge.badgeCode);
  const { worn } = state;
  ext.setTimeout(() => model() && dress(model(), worn), 0);
});

let asked = 0;
const read = async () => {
  if (state.busy || !me()) return;
  asked = me();
  Object.assign(state, { busy: true, failed: false, codes: null, worn: null });
  try {
    const worn = ext.packets.waitFor("in", "HabboUserBadges", { where: ({ values }) => values.userId === me(), timeout: 8000 });
    ext.packets.send("GetSelectedBadges", me());
    ext.packets.send("GetBadges");
    await worn;
    for (let wait = 0; !state.codes && wait < 40; wait++) await new Promise((done) => ext.setTimeout(done, 200));
    state.failed = !state.codes;
  } catch {
    state.failed = true;
  } finally {
    state.busy = false;
  }
};
const wantRead = () => me() && asked !== me() && read();

const wear = async (codes) => {
  const badges = model();
  if (state.busy || !state.codes) return;
  if (!badges) return ext.ui.toast("Your badges are not in yet");
  state.busy = true;
  try {
    const answer = ext.packets.waitFor("in", "HabboUserBadges", { where: ({ values }) => values.userId === me(), timeout: 1500 });
    dress(badges, codes.filter((code) => badges.getBadge(code)).slice(0, SLOTS));
    badges.saveBadgeSelection();
    // Outside a room the hotel says nothing back, so it is asked.
    await answer.catch(async () => {
      const asked = ext.packets.waitFor("in", "HabboUserBadges", { where: ({ values }) => values.userId === me(), timeout: 6000 });
      ext.packets.send("GetSelectedBadges", me());
      await asked;
    });
  } catch {
    // What is worn is not known until the hotel says so.
    state.worn && dress(badges, state.worn);
    ext.ui.toast("The hotel did not answer");
  } finally {
    state.busy = false;
  }
};

// Sets are kept for each user of this browser.
const saved = ext.state({ at: 0 });
const sets = () => ext.storage.get(`sets:${me()}`, []);
const keep = (list) => {
  ext.storage.set(`sets:${me()}`, list);
  saved.at++;
};
const freeName = (list) => {
  let at = list.length + 1;
  while (list.some((set) => set.name === `Set ${at}`)) at++;
  return `Set ${at}`;
};
const add = (name, codes) => {
  const list = sets();
  if (!codes.length || list.length >= SETS) return null;
  const set = { id: list.reduce((most, each) => Math.max(most, each.id), 0) + 1, name: name.trim().slice(0, 40) || freeName(list), codes: [...codes] };
  keep([...list, set]);
  return set;
};
const change = (id, changes) => keep(sets().map((set) => (set.id === id ? { ...set, ...changes } : set)));
const drop = (id) => keep(sets().filter((set) => set.id !== id));
const same = (a, b) => a.length === b.length && a.every((code, at) => code === b[at]);

ext.parts = { ...ext.parts, SLOTS, SETS, state, saved, read, wantRead, wear, sets, add, change, drop, same };
