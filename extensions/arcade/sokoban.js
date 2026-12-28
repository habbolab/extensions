const ext = oc.extension();
const { WAYS } = ext.parts;

// # wall, . goal, $ box, * box on a goal, @ you, + you on a goal. Every level here is our own and solved by the tests.
const LEVELS = [
  ["#####", "#@  #", "# $.#", "#   #", "#####"],
  ["######", "#    #", "# $$ #", "#@..##", "#####"],
  ["######", "#. @ #", "# $# #", "#  $.#", "##   #", " #####"],
  ["######", "#    #", "# #@ #", "# $* #", "# .* #", "#    #", "######"],
  ["#######", "#  .  #", "# .$. #", "# $@$ #", "#  #  #", "#######"],
  ["########", "#      #", "# .**$@#", "#      #", "#####  #", "    ####"],
  ["########", "#  #   #", "# $  $ #", "#..#$# #", "#  .   #", "###@ ###", "  ####"],
  ["#######", "#.   .#", "# $#$ #", "#  @  #", "# $#$ #", "#.   .#", "#######"],
];

const key = (x, y) => `${x},${y}`;

function parse(rows) {
  const level = { walls: [], goals: [], boxes: [], player: null, cells: [] };
  rows.forEach((row, y) => {
    // What is left of the first wall of a row is outside.
    for (let x = row.indexOf("#"); x < row.length; x++) {
      const mark = row[x];
      level.cells.push([x, y]);
      if (mark === "#") level.walls.push([x, y]);
      if (".*+".includes(mark)) level.goals.push([x, y]);
      if ("$*".includes(mark)) level.boxes.push([x, y]);
      if ("@+".includes(mark)) level.player = [x, y];
    }
  });
  return level;
}

// Turned four ways and mirrored, a level fits more rooms.
const TURNS = [([x, y]) => [x, y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x], ([x, y]) => [-x, y], ([x, y]) => [y, x], ([x, y]) => [x, -y], ([x, y]) => [-y, -x]];

// The level laid on free tiles of one height, as near the middle of the room as it goes, or null.
function fit(level, tiles) {
  const all = [...tiles.keys()].map((at) => at.split(",").map(Number));
  if (!all.length) return null;
  const mid = [0, 1].map((at) => all.reduce((sum, c) => sum + c[at], 0) / all.length);
  let best = null;
  for (const turn of TURNS) {
    const cells = level.cells.map(turn);
    const centre = [0, 1].map((at) => cells.reduce((sum, c) => sum + c[at], 0) / cells.length);
    for (const [ax, ay] of all) {
      const [dx, dy] = [ax - cells[0][0], ay - cells[0][1]];
      const far = Math.hypot(centre[0] + dx - mid[0], centre[1] + dy - mid[1]);
      if (best && far >= best.far) continue;
      const height = tiles.get(key(ax, ay));
      if (!cells.every(([x, y]) => tiles.get(key(x + dx, y + dy)) === height)) continue;
      const move = (spot) => {
        const [x, y] = turn(spot);
        return [x + dx, y + dy];
      };
      best = { far, level: { walls: level.walls.map(move), goals: level.goals.map(move), boxes: level.boxes.map(move), player: move(level.player), cells: level.cells.map(move) } };
    }
  }
  return best?.level ?? null;
}

function sokoban(level) {
  const walls = new Set(level.walls.map(([x, y]) => key(x, y)));
  const goals = new Set(level.goals.map(([x, y]) => key(x, y)));
  const history = [];
  const game = { player: [...level.player], boxes: level.boxes.map((box) => [...box]), way: "down", moves: 0, over: false };
  const boxAt = (x, y) => game.boxes.findIndex((box) => box[0] === x && box[1] === y);
  game.move = (way) => {
    if (game.over) return false;
    const [dx, dy] = WAYS[way];
    const [x, y] = [game.player[0] + dx, game.player[1] + dy];
    game.way = way;
    if (walls.has(key(x, y))) return false;
    const box = boxAt(x, y);
    if (box >= 0 && (walls.has(key(x + dx, y + dy)) || boxAt(x + dx, y + dy) >= 0)) return false;
    history.push([[...game.player], box, box >= 0 ? [...game.boxes[box]] : null]);
    if (box >= 0) game.boxes[box] = [x + dx, y + dy];
    game.player = [x, y];
    game.moves++;
    game.over = game.boxes.every(([a, b]) => goals.has(key(a, b)));
    return true;
  };
  game.undo = () => {
    const last = !game.over && history.pop();
    if (!last) return;
    const [player, box, at] = last;
    game.player = player;
    if (box >= 0) game.boxes[box] = at;
    game.moves--;
  };
  game.onGoal = ([x, y]) => goals.has(key(x, y));
  return game;
}

ext.parts = { ...ext.parts, LEVELS, parse, fit, sokoban };
