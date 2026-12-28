const ext = oc.extension();

// As you see the room: up is to the back corner.
const WAYS = { up: [-1, -1], right: [1, -1], down: [1, 1], left: [-1, 1] };
const AHEAD = 2;

const towards = (ways, flipped = false) => {
  const [x, y] = [0, 1].map((at) => Math.sign(ways.reduce((sum, way) => sum + way[at], 0)));
  return flipped ? [y, x] : [x, y];
};

// Walks the way held() points, a list of WAYS, for as long as it gives any.
function steps(held) {
  const engine = () => ext.game.engine;
  let asked = "";
  let next = null;
  const isTile = (x, y) => {
    const map = engine().getFurniStackingHeightMap(engine().activeRoomId);
    return !map || map.validateLocation(x, y, 1, 1, -1, -1, 0, 0, true);
  };
  const go = ([x, y]) => {
    const wanted = `${x},${y}`;
    if (wanted === asked) return;
    asked = wanted;
    ext.game.walk(x, y);
  };
  const ahead = ({ x, y }) => {
    const [dx, dy] = towards(held(), engine().getRoomCanvasIsFlipped(engine().activeRoomId));
    const tiles = [];
    for (let at = 1; at <= AHEAD && (dx || dy) && isTile(x + dx * at, y + dy * at); at++) tiles.push([x + dx * at, y + dy * at]);
    return tiles;
  };
  // It asks two tiles ahead: one tile reaches the hotel too late, and you would stop on every tile.
  const step = (from) => {
    const room = ext.game.session;
    if (!held().length || !room || room.isSpectatorMode || engine().isMoveBlocked()) return;
    const tiles = ahead(from);
    next = tiles.length > 1 ? tiles[0] : null;
    if (tiles.length) go(tiles.at(-1));
  };
  const forget = () => (next = null);

  ext.game.on("roomLeave", forget);
  // Every step the hotel makes you take asks for the next one, as long as something is held.
  ext.packets.intercept("in", "UserUpdate", ({ values }) => {
    if (!held().length) return;
    const mine = ext.game.session?.ownUserRoomId;
    for (let at = 0; at < values.userUpdateCount; at++) {
      const update = values.getUserUpdateData(at);
      if (update?.id === mine && update.isMoving) step({ x: update.targetX, y: update.targetY });
    }
  });

  return {
    // Call when what is held has changed.
    start() {
      asked = "";
      const me = ext.game.me;
      if (me?.x != null) step({ x: Math.round(me.x), y: Math.round(me.y) });
    },
    // Call when nothing is held any more: it stops at the next tile.
    stop() {
      if (next && ext.game.session) go(next);
      forget();
    },
    forget,
  };
}

ext.parts = { ...ext.parts, WAYS, towards, steps };
