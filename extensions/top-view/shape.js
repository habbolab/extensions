const ext = oc.extension();
const { room, heightAt, sizeOf, tilesOf, STACKING } = ext.parts;

const TOO_HIGH = 80;
const round = (z) => Math.round(z * 100) / 100;

// How high each furni is itself. The hotel says it with every furni, as it can depend on its state.
const tall = new Map();
const learn = ({ id, sizeZ }) => tall.set(id, Number(sizeZ) || 0);
const listen = (name, run) => ext.own(oc.onMessage(name, ext.guard(run, `reading ${name}`)));
listen("RoomReady", () => tall.clear());
listen("Objects", (parser) => {
  for (let at = 0; at < parser.getObjectCount(); at++) learn(parser.getObject(at));
});
for (const name of ["ObjectAdd", "ObjectUpdate"]) listen(name, ({ data }) => learn(data));
const topOf = (item) => round(item.z + (tall.get(item.id) ?? 0));
const stackAt = (x, y) => [...room.floor.values()].filter((item) => tilesOf(item).some(([a, b]) => a === x && b === y)).sort((a, b) => b.z - a.z);
const heightOf = (x, y) => Math.max(heightAt(x, y) ?? 0, ...stackAt(x, y).filter(({ name }) => !STACKING.has(name)).map(topOf));

// The directions a furni has, from its own drawings. Empty while they are not there yet.
const directions = (id) => {
  const engine = ext.game.engine;
  const found = engine?.getRoomObject?.(room.id, id, 10)?.getModel?.()?.getNumberArray?.("furniture_allowed_directions") ?? [];
  return [...found].map((degrees) => Math.round(degrees / 45) % 8);
};
// A furni with two sides looks the same from behind.
const facing = (item, dir, known = directions(item.id)) => {
  const back = (dir + 4) % 8;
  if (dir === item.dir || !known.length || known.includes(dir)) return dir;
  return known.includes(back) ? back : item.dir;
};

const MIRROR = { x: (dir) => (8 - dir) % 8, y: (dir) => (12 - dir) % 8 };
// Where a rectangle in an area goes when the area is mirrored and then turned a number of quarters to the right.
function placed({ x, y, w, h, dir }, area, { mirror = "", turn = 0 } = {}) {
  let [across, down] = [area.w, area.h];
  if (mirror === "x") x = across - x - w;
  if (mirror === "y") y = down - y - h;
  if (mirror) dir = MIRROR[mirror](dir);
  for (let at = 0; at < turn; at++) {
    [x, y, w, h] = [down - y - h, x, h, w];
    [across, down] = [down, across];
    dir = (dir + 2) % 8;
  }
  return { x, y, w, h, dir };
}
const heightFor = (z, { heights = "keep", value = 0 }) => round(heights === "one" ? value : heights === "add" ? z + value : z);
// Every furni as it has to be when the area is put down on a tile.
function plan(items, area, [toX, toY], options = {}) {
  const rise = (heightAt(toX, toY) ?? 0) - (heightAt(area.x, area.y) ?? 0);
  return items.map((item) => {
    const [w, h] = sizeOf(item.name, item.dir);
    const spot = placed({ x: item.x - area.x, y: item.y - area.y, w, h, dir: item.dir }, area, options);
    const dir = facing(item, spot.dir);
    const target = { id: item.id, name: item.name, x: toX + spot.x, y: toY + spot.y, z: heightFor(item.z + rise, options), dir };
    const [across, down] = sizeOf(item.name, dir);
    return across === spot.w && down === spot.h ? target : { ...target, stuck: true };
  });
}
function checkPlan(targets) {
  if (targets.flatMap(tilesOf).some(([x, y]) => heightAt(x, y) === null)) throw new Error("It does not fit there");
  if (targets.some(({ z }) => z < 0)) throw new Error("That is under the floor");
  if (targets.some(({ z }) => z > TOO_HIGH)) throw new Error(`Higher than ${TOO_HIGH} is not possible`);
}

Object.assign(ext.parts, { tall, topOf, stackAt, heightOf, directions, facing, placed, plan, checkPlan, round, TOO_HIGH });
