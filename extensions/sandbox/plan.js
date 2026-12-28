const ext = oc.extension();
const { tilesOf, hotel } = ext.parts;

// A sandbox: { map: rows, door, hidden, wall, floor, landscape, items }. A map row has a tile height or x per tile.
const SIDE = 64;
const MARGIN = 3;
const UNDOS = 50;

const emptyRows = () => Array(SIDE).fill("x".repeat(SIDE));
const heightOf = (map, x, y) => {
  const tile = map[y]?.[x];
  return !tile || tile === "x" ? null : parseInt(tile, 36);
};
// Sets all tiles between two corners to a height, or takes them away with null.
function setTiles(map, from, to, height) {
  const tile = height === null ? "x" : height.toString(36);
  const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
  const [top, bottom] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
  return map.map((row, y) =>
    y < top || y > bottom ? row : [...row].map((old, x) => (x >= left && x <= right ? tile : old)).join(""));
}
function newPlan(wide, deep) {
  const door = { x: MARGIN - 1, y: MARGIN + Math.floor(deep / 2), dir: 2 };
  let map = setTiles(emptyRows(), { x: MARGIN, y: MARGIN }, { x: MARGIN + wide - 1, y: MARGIN + deep - 1 }, 0);
  map = setTiles(map, door, door, 0);
  return { map, door, hidden: false, wall: "201", floor: "111", landscape: "1", items: [] };
}
const tileCount = (map) => map.reduce((sum, row) => sum + [...row].filter((tile) => tile !== "x").length, 0);

// The floor under what stands on these tiles, or null when not all of them are floor.
function floorUnder(map, tiles) {
  const heights = tiles.map(([x, y]) => heightOf(map, x, y));
  return heights.includes(null) ? null : Math.max(...heights);
}
// Where a furni comes to stand: on the floor and on top of everything on the same tiles. size(item) is its height.
function restOn(plan, item, size) {
  const tiles = tilesOf(item);
  const floor = floorUnder(plan.map, tiles);
  if (floor === null) return null;
  const taken = new Set(tiles.map(([x, y]) => `${x} ${y}`));
  let z = floor;
  for (const other of plan.items)
    if (!other.wall && other.id !== item.id && tilesOf(other).some(([x, y]) => taken.has(`${x} ${y}`))) z = Math.max(z, other.z + size(other));
  return Math.round(z * 100) / 100;
}
const nextId = (items) => Math.max(0, ...items.map(({ id }) => id)) + 1;

const WALL = /^:w=(-?\d+),(-?\d+) l=(-?\d+),(-?\d+) ([lr])$/;
const wallAt = (at) => {
  const found = WALL.exec(at);
  return found && { wx: Number(found[1]), wy: Number(found[2]), lx: Number(found[3]), ly: Number(found[4]), side: found[5] };
};

// The plan as room tools keep a copy of a room. Empty rows and columns in front of the floor are left out.
function recordOf(plan, title) {
  const used = [];
  plan.map.forEach((row, y) => [...row].forEach((tile, x) => tile !== "x" && used.push({ x, y })));
  // One empty row and column stay, as the walls stand on those.
  const rest = used.filter(({ x, y }) => x !== plan.door.x || y !== plan.door.y);
  const first = (axis) => Math.max(0, Math.min(...rest.map((tile) => tile[axis] - 1), plan.door[axis]));
  const [left, top] = [first("x"), first("y")];
  const rows = plan.map.slice(top).map((row) => row.slice(left).replace(/x+$/, ""));
  while (rows.length && !rows.at(-1)) rows.pop();
  const width = Math.max(...rows.map((row) => row.length));
  const moved = (at) => {
    const { wx, wy, lx, ly, side } = wallAt(at);
    return `:w=${wx - left},${wy - top} l=${lx},${ly} ${side}`;
  };
  return {
    part: false,
    title,
    hotel: hotel(),
    room: 0,
    owner: "",
    at: Date.now(),
    map: rows.map((row) => row.padEnd(width, "x")).join("\r"),
    door: { x: plan.door.x - left, y: plan.door.y - top, dir: plan.door.dir },
    look: { floor: plan.floor, wall: plan.wall, landscape: plan.landscape },
    walls: { hidden: plan.hidden, wall: 0, floor: 0, tall: -1 },
    floor: plan.items.filter((item) => !item.wall).map(({ id, name, x, y, z, dir, state }) => ({ id, name, x: x - left, y: y - top, z, dir, state: String(state) })),
    wall: plan.items.filter((item) => item.wall).map(({ id, name, at, state }) => ({ id, name, at: moved(at), state: String(state) })),
    bots: [],
    hides: {},
    links: {},
    colors: {},
    labels: [],
    screens: [],
    area: null,
    size: null,
    base: 0,
  };
}
const fileOf = (record) => JSON.stringify({ format: "room-tools", version: 1, records: [record] });

// A plan from a file of room tools. Only rooms, as a part of a room has no floor.
function planOf(file) {
  const record = file?.format === "room-tools" ? file.records?.find((each) => !each.part && each.map) : null;
  if (!record) throw new Error("No room in this file");
  const rows = String(record.map).split("\r").slice(0, SIDE - MARGIN);
  const map = emptyRows().map((empty, y) => ("x".repeat(MARGIN) + (rows[y - MARGIN] ?? "").replace(/[^0-9a-wx]/g, "x") + empty).slice(0, SIDE));
  const move = ({ x, y }) => ({ x: x + MARGIN, y: y + MARGIN });
  const moved = (at) => {
    const { wx, wy, lx, ly, side } = wallAt(at);
    return `:w=${wx + MARGIN},${wy + MARGIN} l=${lx},${ly} ${side}`;
  };
  const floor = (record.floor ?? []).map((item) => ({ name: String(item.name), ...move(item), z: Number(item.z) || 0, dir: (Number(item.dir) || 0) & 7, state: Number(item.state) || 0 }));
  const wall = (record.wall ?? []).filter((item) => wallAt(item.at)).map((item) => ({ name: String(item.name), wall: true, at: moved(item.at), state: Number(item.state) || 0 }));
  const look = record.look ?? {};
  return {
    map,
    door: record.door ? { ...move(record.door), dir: record.door.dir ?? 2 } : newPlan(1, 1).door,
    hidden: Boolean(record.walls?.hidden),
    wall: String(look.wall ?? "201"),
    floor: String(look.floor ?? "111"),
    landscape: String(look.landscape ?? "1"),
    items: [...floor, ...wall].map((item, at) => ({ id: at + 1, ...item })),
  };
}

// Keeps what a plan was before a change, to take it back.
function history() {
  const past = [];
  return {
    keep(plan) {
      past.push(JSON.stringify(plan));
      if (past.length > UNDOS) past.shift();
    },
    back: () => (past.length ? JSON.parse(past.pop()) : null),
    get size() {
      return past.length;
    },
  };
}

ext.parts = { ...ext.parts, SIDE, heightOf, setTiles, newPlan, tileCount, floorUnder, restOn, nextId, wallAt, recordOf, fileOf, planOf, history };
