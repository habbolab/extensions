const ext = oc.extension();

// Furni, wall items and whoever walks around; the client's cursors are left out.
const CATEGORIES = [10, 20, 100];
const MAPS = ["_numberMap", "_stringMap", "_objectMap", "_numberArrayMap", "_stringArrayMap"];

// Makes one model say what another says. Everything about how a thing looks, hidden or see through, is in there.
function copyModel(from, to) {
  let changed = false;
  for (const name of MAPS) {
    for (const [key, value] of from[name])
      if (!to[name].has(key) || !Object.is(to[name].get(key), value)) {
        to[name].set(key, value);
        changed = true;
      }
    for (const key of to[name].keys()) if (!from[name].has(key)) changed = to[name].delete(key);
  }
  if (changed) to._updateID++;
}

// Whether the client draws anything of it on your screen. What it hides stays out of the miniature.
function isShown(object) {
  const visualization = object.getVisualization();
  for (let at = 0; at < (visualization?.spriteCount ?? 0); at++) {
    const sprite = visualization.getSprite(at);
    if (sprite?.visible && sprite.alpha !== 0 && (sprite.asset || sprite.nativeTexture)) return true;
  }
  return false;
}

// Whether a wall item hangs on a wall that is turned towards you: the walls in front are not drawn.
const onBackWall = (direction, turn) => (((direction - 90 - 90 * turn) % 360) + 360) % 360 <= 90;

function copyObject(from, to) {
  to.setLocation(from.getLocation());
  to.setDirection(from.getDirection());
  to.setState(from.getState(0), 0);
  copyModel(from.getModel(), to.getModel());
}

// Keeps the things in the room `to` the same as those you see in `from`. `made` is what is there already.
function mirror(engine, from, to, made, turn) {
  const seen = new Set();
  for (const category of CATEGORIES)
    for (let at = 0; at < engine.getRoomObjectCount(from, category); at++) {
      const real = engine.getRoomObjectWithIndex(from, at, category);
      if (!real || !isShown(real) || (category === 20 && !onBackWall(real.getDirection().x, turn))) continue;
      const id = real.getId();
      const key = `${category}:${id}`;
      let copy = made.get(key);
      if (copy && copy.type !== real.getType()) {
        engine.getRoom(to).disposeObject(id, category);
        copy = null;
      }
      if (!copy) {
        const object = engine.createObject(String(to), id, real.getType(), category);
        if (!object) continue;
        // It only looks, so nothing of its own makes it move or change.
        object.setEventHandler(null);
        copy = { object, type: real.getType(), id, category };
        made.set(key, copy);
      }
      copyObject(real, copy.object);
      seen.add(key);
    }
  for (const [key, { id, category }] of made)
    if (!seen.has(key)) {
      engine.getRoom(to).disposeObject(id, category);
      made.delete(key);
    }
}

ext.parts = { ...ext.parts, mirror, copyObject, copyModel, isShown, onBackWall };
