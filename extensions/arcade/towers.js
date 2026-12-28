const ext = oc.extension();
const { WAYS } = ext.parts;

// Tower defence on a set of tiles "x,y": what comes walks from `spawn` to `exit`, around the towers.
const KINDS = {
  robot: { cost: 20, range: 1.9, damage: 2, wait: 0.45 },
  cannon: { cost: 35, range: 2.6, damage: 5, wait: 1.3, splash: 1 },
};
const LIVES = 10;
const PARTS = 60;
const PAUSE = 6;
const SMALLEST = 16;

const key = ([x, y]) => `${x},${y}`;
const cell = (text) => text.split(",").map(Number);
const around = ([x, y]) => Object.values(WAYS).map(([a, b]) => [x + a, y + b]);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Steps from every tile to `from`, not through what is blocked.
function paths(tiles, from, blocked) {
  const steps = new Map([[key(from), 0]]);
  const queue = [from];
  for (let at = 0; at < queue.length; at++) {
    const far = steps.get(key(queue[at])) + 1;
    for (const next of around(queue[at])) {
      const name = key(next);
      if (tiles.has(name) && !blocked.has(name) && !steps.has(name)) {
        steps.set(name, far);
        queue.push(next);
      }
    }
  }
  return steps;
}
const farthest = (tiles, from) => cell([...paths(tiles, from, new Map())].reduce((best, each) => (each[1] > best[1] ? each : best))[0]);

function towers(tiles) {
  if (tiles.size < SMALLEST) return null;
  const spawn = farthest(tiles, cell(tiles.values().next().value));
  const exit = farthest(tiles, spawn);
  const built = new Map();
  let steps = paths(tiles, exit, built);
  if (!steps.has(key(spawn)) || steps.get(key(spawn)) < 4) return null;
  const game = { spawn, exit, towers: built, enemies: [], shots: [], cursor: [...spawn], wave: 0, lives: LIVES, parts: PARTS, score: 0, over: false, left: 0, wait: PAUSE };
  let ids = 0;
  let due = 0;

  const nextFrom = (at) => around(at).find((spot) => steps.get(key(spot)) < steps.get(key(at)));

  game.path = () => {
    const way = [spawn];
    for (let at = nextFrom(spawn); at; at = nextFrom(at)) way.push(at);
    return way;
  };
  // Why a tower can not stand here, or "".
  game.refusal = (spot, kind) => {
    const name = key(spot);
    if (!tiles.has(name) || name === key(spawn) || name === key(exit)) return "Not here";
    if (built.has(name)) return "Already a tower";
    if (game.parts < KINDS[kind].cost) return "Not enough parts";
    if (game.enemies.some((enemy) => key(enemy.from) === name || key(enemy.to) === name)) return "Something is there";
    const after = paths(tiles, exit, new Map([...built, [name, null]]));
    return after.has(key(spawn)) && game.enemies.every((enemy) => after.has(key(enemy.to))) ? "" : "The way would be shut";
  };
  game.build = (spot, kind) => {
    const refused = game.over ? "Over" : game.refusal(spot, kind);
    if (refused) return refused;
    built.set(key(spot), { kind, at: [...spot], ready: 0, aim: null });
    game.parts -= KINDS[kind].cost;
    steps = paths(tiles, exit, built);
    return "";
  };
  game.sell = (spot) => {
    const tower = built.get(key(spot));
    if (!tower || game.over) return;
    built.delete(key(spot));
    game.parts += Math.floor(KINDS[tower.kind].cost / 2);
    steps = paths(tiles, exit, built);
  };
  game.move = (way) => {
    const [a, b] = WAYS[way];
    const to = [game.cursor[0] + a, game.cursor[1] + b];
    if (tiles.has(key(to))) game.cursor = to;
  };
  // Sends the next wave now.
  game.call = () => {
    if (game.over || game.left) return;
    game.wave++;
    game.left = 5 + game.wave;
    game.wait = PAUSE;
    due = 0;
  };

  const enter = () => {
    const big = game.wave % 4 === 0;
    const health = (6 + game.wave * game.wave * 0.6 + game.wave * 3) * (big ? 3 : 1);
    game.enemies.push({ id: ++ids, big, health, full: health, speed: big ? 0.8 : 1.2 + Math.min(game.wave, 12) * 0.05, from: [...spawn], to: nextFrom(spawn), share: 0 });
  };
  const place = (enemy) => [0, 1].map((at) => enemy.from[at] + (enemy.to[at] - enemy.from[at]) * enemy.share);
  game.place = place;

  function walk(seconds) {
    for (const enemy of [...game.enemies]) {
      enemy.share += enemy.speed * seconds;
      while (enemy.share >= 1) {
        enemy.share -= 1;
        enemy.from = enemy.to;
        const next = nextFrom(enemy.from);
        if (!next) {
          game.enemies.splice(game.enemies.indexOf(enemy), 1);
          game.lives = Math.max(0, game.lives - (enemy.big ? 3 : 1));
          break;
        }
        enemy.to = next;
      }
    }
  }
  function fire(seconds) {
    game.shots = game.shots.filter((shot) => (shot.left -= seconds) > 0);
    for (const tower of built.values()) {
      tower.ready = Math.max(0, tower.ready - seconds);
      const kind = KINDS[tower.kind];
      // The one that is furthest on goes first.
      const target = game.enemies.filter((enemy) => distance(place(enemy), tower.at) <= kind.range).sort((a, b) => steps.get(key(a.to)) - steps.get(key(b.to)))[0];
      if (!target) continue;
      const spot = place(target);
      tower.aim = spot;
      if (tower.ready) continue;
      tower.ready = kind.wait;
      for (const enemy of kind.splash ? game.enemies.filter((each) => distance(place(each), spot) <= kind.splash) : [target]) enemy.health -= kind.damage;
      game.shots.push({ from: tower.at, to: spot, left: 0.12 });
    }
    for (const enemy of [...game.enemies]) {
      if (enemy.health > 0) continue;
      game.enemies.splice(game.enemies.indexOf(enemy), 1);
      game.parts += enemy.big ? 12 : 4;
      game.score += enemy.big ? 30 : 10;
    }
  }
  game.tick = (seconds) => {
    if (game.over) return;
    if (!game.left && !game.enemies.length) {
      game.wait -= seconds;
      if (game.wait <= 0) game.call();
    }
    if (game.left) {
      due -= seconds;
      if (due <= 0) {
        enter();
        game.left--;
        due = 0.9;
      }
    }
    walk(seconds);
    fire(seconds);
    game.over = !game.lives;
  };
  return game;
}

ext.parts = { ...ext.parts, TOWERS: KINDS, towers };
