const ext = oc.extension();
const { layer, overlay, TOWERS } = ext.parts;

// How each game looks in the room: furni only you see, moved along with the rules.
const PIECES = {
  head: "hween_c19_slimeblob", body: "pillow*9", food: "petfood6",
  wall: "bc_metalcrate*1", box: "party_crate1_4", stored: "party_crate1_2", goal: "eleblock9", player: "penguin_robot",
  spawn: "eleblock9", exit: "eleblock7", robot: "penguin_robot", cannon: "pirate_cannonballs", walker: "hween_c19_slimeblob", big: "xmas_c25_minirobotdino",
};
// Walls can be seen through, so that no goal or box hides behind one.
const WALL = 0.6;
const DEGREES = { up: 0, right: 90, down: 180, left: 270 };

const local = layer(1020);

function scene(room, floor) {
  const at = ([x, y], lift = 0) => ({ x, y, z: floor.z(Math.round(x), Math.round(y)) + lift });
  const make = (piece, spot, degrees = 90, lift = 0) => local.furni(room, PIECES[piece], at(spot, lift), degrees);
  return { at, make };
}

// One handle per thing in `wanted` (a Map key to [piece, spot, degrees, lift]); what is gone is taken out of the room.
function follow(view, wanted) {
  const shown = view.shown ?? (view.shown = new Map());
  for (const [name, { handle, piece }] of shown) {
    if (wanted.get(name)?.[0] === piece) continue;
    handle.remove();
    shown.delete(name);
  }
  for (const [name, [piece, spot, degrees = 90, lift = 0]] of wanted) {
    const has = shown.get(name);
    if (!has) {
      const handle = view.make(piece, spot, degrees, lift);
      if (handle) shown.set(name, { handle, piece });
      continue;
    }
    if (piece === "wall") has.handle.alpha(WALL);
    has.handle.place(view.at(spot, lift));
    has.handle.face(degrees);
  }
}

const DRAWS = {
  snake(view, game) {
    const wanted = new Map(game.body.map((part, place) => [`part ${place}`, [place ? "body" : "head", part]]));
    if (game.food) wanted.set("food", ["food", game.food]);
    follow(view, wanted);
  },
  sokoban(view, game, level) {
    const wanted = new Map();
    level.goals.forEach((spot, n) => wanted.set(`goal ${n}`, ["goal", spot]));
    level.walls.forEach((spot, n) => wanted.set(`wall ${n}`, ["wall", spot]));
    game.boxes.forEach((spot, n) => wanted.set(`box ${n}`, [game.onGoal(spot) ? "stored" : "box", spot, 90, 0.01]));
    wanted.set("player", ["player", game.player, DEGREES[game.way], 0.02]);
    follow(view, wanted);
  },
  towers(view, game) {
    const wanted = new Map([["spawn", ["spawn", game.spawn]], ["exit", ["exit", game.exit]]]);
    for (const [name, tower] of game.towers) {
      const aim = tower.aim && Math.atan2(tower.aim[0] - tower.at[0], tower.at[1] - tower.aim[1]);
      wanted.set(`tower ${name}`, [tower.kind, tower.at, aim === null ? 90 : (Math.round(aim / (Math.PI / 2)) * 90 + 360) % 360]);
    }
    for (const enemy of game.enemies) wanted.set(`enemy ${enemy.id}`, [enemy.big ? "big" : "walker", game.place(enemy), 90, 0.02]);
    follow(view, wanted);
  },
};

// What tower defence draws on the floor: the way, the cursor with its reach, shots and how hurt what walks is.
let drawn = null;
const lines = overlay({
  marks({ tile, point, stroke, fill, zoom }) {
    if (!drawn) return;
    const { view, game, kind } = drawn;
    const corner = ([x, y]) => tile(x, y, view.at([x, y]).z);
    stroke(game.path().map(corner), { color: 0xffffff, alpha: 0.25, width: 1 });
    const [x, y] = game.cursor;
    const reach = TOWERS[game.towers.get(`${x},${y}`)?.kind ?? kind].range;
    const circle = Array.from({ length: 32 }, (_, n) => point(x + Math.cos((n / 16) * Math.PI) * reach, y + Math.sin((n / 16) * Math.PI) * reach, view.at([x, y]).z)).flat();
    stroke([circle], { color: 0xffffff, alpha: 0.5, width: 1 });
    stroke([corner(game.cursor)], { color: 0x000000, width: 5 });
    stroke([corner(game.cursor)], { color: game.towers.has(`${x},${y}`) || !game.refusal(game.cursor, kind) ? 0xffd21e : 0xe0503c, width: 2 });
    for (const shot of game.shots) {
      const [from, to] = [shot.from, shot.to].map((spot) => point(spot[0], spot[1], view.at(spot).z + 0.5));
      stroke([[...from, ...to]], { color: 0xfff2a0, width: 2 }, false);
    }
    for (const enemy of game.enemies) {
      const spot = game.place(enemy);
      const [px, py] = point(spot[0], spot[1], view.at(spot).z + 1.4);
      const bar = (share, color) => fill([[px - 12 * zoom, py, px - 12 * zoom + 24 * zoom * share, py, px - 12 * zoom + 24 * zoom * share, py + 3, px - 12 * zoom, py + 3]], { color });
      bar(1, 0x222222);
      bar(Math.max(0, enemy.health / enemy.full), 0x4fd04f);
    }
  },
});
function marks(next) {
  drawn = next;
  lines.show(Boolean(next));
  if (next) lines.redraw();
}

function clear() {
  marks(null);
  local.clear();
}

ext.parts = { ...ext.parts, scene, DRAWS, marks, clearScene: clear, local };
