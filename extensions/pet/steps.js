const ext = oc.extension();

// Where a companion goes: next to you, on free tiles, by the shortest way.
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
const LONG = 14;
const STAIR = 1.1;

const key = (x, y) => `${x},${y}`;
const apart = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
// The way to look from one tile to another, 0 to 7.
const facing = (from, to) => (Math.round(Math.atan2(to.x - from.x, from.y - to.y) / (Math.PI / 4)) + 8) % 8;

// The next tile from `at` towards `you`: { x, y, z, jump }, or nothing to stay. `behind` is where you just were.
// `jump` says there is no way there on foot, so it is simply put down.
function toward(tiles, at, you, behind) {
  const there = (spot) => apart(spot, you) === 1 && tiles.has(key(spot.x, spot.y));
  const on = tiles.has(key(at.x, at.y));
  if (on && apart(at, you) === 1) return null;
  const aim = behind && there(behind) ? behind : null;
  const first = new Map([[key(at.x, at.y), null]]);
  let queue = on ? [at] : [];
  let found = null;
  for (let far = 0; far < LONG && queue.length && !found; far++) {
    const next = [];
    for (const from of queue) {
      for (const [a, b] of AROUND) {
        const spot = { x: from.x + a, y: from.y + b };
        const name = key(spot.x, spot.y);
        if (first.has(name) || !tiles.has(name) || Math.abs(tiles.get(name) - tiles.get(key(from.x, from.y))) > STAIR) continue;
        const step = first.get(key(from.x, from.y)) ?? spot;
        first.set(name, step);
        next.push(spot);
        if (there(spot) && (!found || (aim && spot.x === aim.x && spot.y === aim.y))) found = step;
      }
    }
    queue = next;
  }
  const to = found ?? aim ?? AROUND.map(([a, b]) => ({ x: you.x + a, y: you.y + b })).find(there);
  return to ? { x: to.x, y: to.y, z: tiles.get(key(to.x, to.y)), jump: !found } : null;
}

// What a companion does with what you do. `has` are the postures its kind knows.
function mood({ posture, dancing, idle }, has) {
  const first = (...wanted) => wanted.find((each) => has.includes(each)) ?? "std";
  if (posture === "mv") return "std";
  if (posture === "lay") return first("lay", "slp", "sit");
  if (posture === "sit") return first("sit");
  if (dancing) return first("dnc", "pla", "jmp", "wag");
  if (idle) return first("slp", "lay", "sit");
  return "std";
}

ext.parts = { ...ext.parts, toward, facing, apart, mood };
