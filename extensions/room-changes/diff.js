const ext = oc.extension();

// A furni as it is kept: [id, typeId, wall, x, y, z, dir, state, busy].
const [ID, TYPE, WALL, X, Y, Z, DIR, STATE, BUSY] = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const BUILDERS_CLUB = 2147418112;
// Furni whose state changes by itself or by being used: that is no change to the room.
const NOISY = /^(wf_|es_|bb_|bf_|fball|football|edice|hc_dice|bottle|habbowheel|queue_tile)|dice|counter|score|timer|gate|door|roller|vendor|tele|vending/i;
// Kept out altogether, so that nothing hidden is pointed out.
const HIDDEN = /invisible|_invis/i;

const rounded = (value) => Math.round((value ?? 0) * 100) / 100;
const rowOf = (item, busy = false) => [item.id, item.typeId, item.wall ? 1 : 0, rounded(item.x), rounded(item.y), rounded(item.z), item.dir ?? 0, String(item.state ?? ""), ...(busy ? [1] : [])];

const moved = (was, now) => was[DIR] !== now[DIR] || [X, Y, Z].some((at) => Math.abs(was[at] - now[at]) > 0.01);
const placeOf = (row) => [row[TYPE], row[WALL], row[X], row[Y], row[Z], row[DIR]].join();

// What changed from `before` to `after`: [{ kind, now, was }]. classOf gives the class of a row's furni.
function diffOf(before, after, classOf) {
  const old = new Map(before.map((row) => [`${row[WALL]} ${row[ID]}`, row]));
  const added = [];
  const found = [];
  for (const now of after) {
    const key = `${now[WALL]} ${now[ID]}`;
    const was = old.get(key);
    old.delete(key);
    const name = classOf(now);
    if (HIDDEN.test(name)) continue;
    if (!was || was[TYPE] !== now[TYPE]) added.push({ kind: "added", now, was: null });
    // What rollers and wired keep moving or switching is left alone.
    else if (was[BUSY] || now[BUSY]) continue;
    else if (moved(was, now)) found.push({ kind: "moved", now, was });
    else if (was[STATE] !== now[STATE] && !NOISY.test(name)) found.push({ kind: "state", now, was });
  }
  const removed = [...old.values()].filter((was) => !HIDDEN.test(classOf(was)));
  // Builders Club furni that is placed again gets another id: the same furni on the same spot is no change.
  const spots = new Map(removed.filter((was) => was[ID] >= BUILDERS_CLUB).map((was) => [placeOf(was), was]));
  const fresh = added.filter(({ now }) => {
    const was = now[ID] >= BUILDERS_CLUB && spots.get(placeOf(now));
    if (!was) return true;
    spots.delete(placeOf(now));
    removed.splice(removed.indexOf(was), 1);
    return false;
  });
  return [...fresh, ...removed.map((was) => ({ kind: "removed", now: null, was })), ...found];
}

const countsOf = (changes) => {
  const counts = { added: 0, removed: 0, moved: 0, state: 0 };
  for (const { kind } of changes) counts[kind]++;
  return counts;
};
const WORDS = { added: "added", removed: "removed", moved: "moved", state: "switched" };
const summaryOf = (changes) => Object.entries(countsOf(changes)).filter(([, count]) => count).map(([kind, count]) => `${count} ${WORDS[kind]}`).join(", ");

ext.parts = { ...ext.parts, ROW: { ID, TYPE, WALL, X, Y, Z, DIR, STATE }, rowOf, diffOf, countsOf, summaryOf };
