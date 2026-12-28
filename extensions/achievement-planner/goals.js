const ext = oc.extension();

const ARCHIVED = 2;
const BY_WIRED = 4;
const NEVER_SHOW = 1;
const OBSOLETE = -1;

const goalOf = (data) => {
  const hidden = data.displayMethod === NEVER_SHOW;
  const need = data.scoreLimit;
  const have = Math.max(0, Math.min(need, data.currentPoints));
  return {
    id: data.achievementId,
    code: data.badgeId,
    group: data.code,
    kind: data.category,
    level: data.level,
    levels: data.levelCount,
    done: data.finalLevel,
    have: hidden ? null : have,
    need: hidden ? null : need,
    total: need + data.scoreAtStartOfLevel,
    reward: data.levelRewardPointType >= 0 ? data.levelRewardPoints : 0,
    rewardType: data.levelRewardPointType,
    open: data.category !== "" && data.category !== "invisible" && data.state !== ARCHIVED && data.state !== BY_WIRED && data.displayMethod !== OBSOLETE,
  };
};
const share = (goal) => (goal.need ? goal.have / goal.need : -1);
const rest = (goal) => (goal.need ? goal.need - goal.have : Infinity);
// The closest first: most of the level done, then the least left.
const closest = (a, b) => share(b) - share(a) || rest(a) - rest(b) || a.id - b.id;

const state = ext.state({ goals: null, busy: false, failed: false, version: 0 });
let owner = 0;
const me = () => ext.game.me?.id ?? 0;
const put = (list) => {
  state.goals = list;
  state.version++;
};
ext.packets.intercept("in", "Achievements", ({ values }) => put(new Map(values.achievements.map((data) => [data.achievementId, goalOf(data)]))));
ext.packets.intercept("in", "Achievement", ({ values }) => state.goals && put(new Map(state.goals).set(values.achievement.achievementId, goalOf(values.achievement))));

const read = async () => {
  if (state.busy || !me()) return;
  owner = me();
  Object.assign(state, { busy: true, failed: false });
  try {
    await ext.packets.request("GetAchievements", [], "Achievements", { timeout: 8000 });
  } catch {
    state.failed = true;
  } finally {
    state.busy = false;
  }
};
const wantRead = () => {
  if (!me() || owner === me()) return;
  if (owner) put(null);
  read();
};

// Pins are kept for each user of this browser.
const pins = () => ext.storage.get(`pins:${me()}`, []);
const pinned = (id) => pins().includes(id);
const pin = (id) => {
  ext.storage.set(`pins:${me()}`, pinned(id) ? pins().filter((each) => each !== id) : [...pins(), id]);
  state.version++;
};

ext.parts = { ...ext.parts, goalOf, closest, share, state, read, wantRead, pins, pinned, pin };
