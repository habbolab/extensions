const ext = oc.extension();

// The rules of snake on a set of tiles "x,y". What is not in the set is a wall.
const WAYS = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
const BACK = { up: "down", down: "up", left: "right", right: "left" };
const START = 3;
const SMALLEST = 12;
const ROOM = 4;

const key = ([x, y]) => `${x},${y}`;
const cell = (text) => text.split(",").map(Number);

// A straight run of tiles to start on, as near the middle as there is one with room ahead.
function startOf(tiles) {
  const all = [...tiles].map(cell);
  const mid = [0, 1].map((at) => all.reduce((sum, c) => sum + c[at], 0) / all.length);
  all.sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1]));
  for (let ahead = ROOM; ahead > 0; ahead--)
    for (const [x, y] of all)
      for (const way of ["right", "down", "left", "up"]) {
        const [dx, dy] = WAYS[way];
        const run = Array.from({ length: START + ahead }, (_, at) => [x + dx * (at - START + 1), y + dy * (at - START + 1)]);
        if (run.every((each) => tiles.has(key(each)))) return { way, body: run.slice(0, START).reverse() };
      }
  return null;
}

function snake(tiles, random = Math.random) {
  const start = tiles.size >= SMALLEST ? startOf(tiles) : null;
  if (!start) return null;
  const game = { body: start.body, way: start.way, food: null, score: 0, over: false };
  const turns = [];
  const drop = () => {
    const taken = new Set(game.body.map(key));
    const free = [...tiles].filter((at) => !taken.has(at));
    game.food = free.length ? cell(free[Math.floor(random() * free.length)]) : null;
    if (!game.food) game.over = true;
  };
  game.turn = (way) => {
    const last = turns.at(-1) ?? game.way;
    if (turns.length < 2 && way !== last && way !== BACK[last]) turns.push(way);
  };
  game.tick = () => {
    if (game.over) return;
    game.way = turns.shift() ?? game.way;
    const [dx, dy] = WAYS[game.way];
    const head = [game.body[0][0] + dx, game.body[0][1] + dy];
    const eats = game.food && key(head) === key(game.food);
    // The tail moves away unless the snake grows.
    const solid = eats ? game.body : game.body.slice(0, -1);
    if (!tiles.has(key(head)) || solid.some((part) => key(part) === key(head))) return void (game.over = true);
    game.body.unshift(head);
    if (!eats) return void game.body.pop();
    game.score++;
    drop();
  };
  // How long a step takes, in ms: it gets quicker as the snake grows.
  game.pace = () => Math.max(140, 340 - game.score * 7);
  drop();
  return game;
}

ext.parts = { ...ext.parts, WAYS, snake };
