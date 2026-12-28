import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const parts = () => load(["arcade/snake.js", "arcade/sokoban.js", "arcade/towers.js"]).ext.parts;
const room = (w, h, height = 0) => new Map(Array.from({ length: w * h }, (_, n) => [`${n % w},${Math.floor(n / w)}`, height]));
const set = (w, h) => new Set(room(w, h).keys());

test("snake eats, grows, and dies against a wall or itself", () => {
  const { snake } = parts();
  assert.equal(snake(set(3, 3)), null);
  const game = snake(set(8, 8), () => 0);
  assert.equal(game.body.length, 3);
  const [x, y] = game.body[0];
  game.food = [x + 1, y];
  game.tick();
  assert.equal(game.score, 1);
  assert.equal(game.body.length, 4);
  // Back the way it came is not a turn.
  game.turn("left");
  game.tick();
  assert.equal(game.way, "right");
  for (let n = 0; n < 10; n++) game.tick();
  assert.equal(game.over, true);
});

test("snake may follow its own tail but not run into itself", () => {
  const { snake } = parts();
  const game = snake(set(6, 6), () => 0);
  game.body = [[2, 2], [2, 3], [1, 3], [1, 2]];
  game.food = [5, 5];
  game.way = "up";
  game.turn("left");
  game.tick();
  assert.equal(game.over, false);
  game.body = [[2, 2], [2, 3], [1, 3], [1, 2], [1, 1]];
  game.way = "up";
  game.turn("left");
  game.tick();
  assert.equal(game.over, true);
});

test("every sokoban level has as many goals as boxes and can be solved", () => {
  const { LEVELS, parse, sokoban } = parts();
  for (const [at, rows] of LEVELS.entries()) {
    const level = parse(rows);
    assert.equal(level.goals.length, level.boxes.length, `level ${at + 1}`);
    const seen = new Set();
    let queue = [sokoban(level)];
    const stateOf = (game) => `${game.player} ${game.boxes.map(String).sort()}`;
    const copy = (game) => sokoban({ ...level, player: game.player, boxes: game.boxes });
    let solved = false;
    for (let moves = 0; !solved && queue.length && moves < 150; moves++) {
      const next = [];
      for (const game of queue)
        for (const way of ["up", "right", "down", "left"]) {
          const after = copy(game);
          if (!after.move(way) || seen.has(stateOf(after))) continue;
          seen.add(stateOf(after));
          solved ||= after.over;
          next.push(after);
        }
      queue = next;
      assert.ok(seen.size < 2_000_000);
    }
    assert.ok(solved, `level ${at + 1}`);
  }
});

test("a sokoban level is laid on free tiles only, and undo takes a move back", () => {
  const { LEVELS, parse, fit, sokoban } = parts();
  assert.equal(fit(parse(LEVELS[0]), room(4, 4)), null);
  const tiles = room(9, 9);
  tiles.delete("0,0");
  const laid = fit(parse(LEVELS[0]), tiles);
  assert.ok(laid.cells.every(([x, y]) => tiles.has(`${x},${y}`)));
  const game = sokoban(parse(LEVELS[0]));
  assert.equal(game.move("up"), false);
  assert.equal(game.move("down"), true);
  assert.equal(game.move("right"), true);
  assert.equal(game.over, true);
  game.undo();
  assert.equal(game.moves, 2);
});

test("a tower never shuts the way, and lives go when nothing shoots", () => {
  const { towers } = parts();
  const game = towers(set(10, 3));
  assert.ok(game);
  const column = game.spawn[0] < 5 ? 4 : 5;
  assert.equal(game.build([column, 0], "robot"), "");
  assert.equal(game.build([column, 1], "robot"), "");
  assert.equal(game.build([column, 2], "robot"), "The way would be shut");
  assert.equal(game.build(game.spawn, "robot"), "Not here");
  assert.equal(game.build([1, 1], "cannon"), "Not enough parts");
  game.sell([column, 0]);
  assert.equal(game.parts, 30);
  const bare = towers(set(10, 3));
  for (let n = 0; n < 4000 && !bare.over; n++) bare.tick(0.05);
  assert.equal(bare.over, true);
  assert.equal(bare.lives, 0);
});

test("towers kill and pay", () => {
  const { towers } = parts();
  const game = towers(set(10, 3));
  game.parts = 1000;
  for (let x = 1; x < 9; x++) game.build([x, game.spawn[1] === 0 ? 2 : 0], "cannon");
  game.call();
  for (let n = 0; n < 600 && game.wave === 1; n++) game.tick(0.05);
  assert.ok(game.score > 0);
  assert.ok(game.lives > 0);
});
