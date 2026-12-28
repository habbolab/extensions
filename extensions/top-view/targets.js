const ext = oc.extension();
const { room, sizeOf, directions, plan, checkPlan } = ext.parts;

const asItIs = ({ id, name, x, y, z, dir }) => ({ id, name, x, y, z, dir });
const changedOnly = (targets) =>
  targets.filter(({ id, x, y, z, dir }) => {
    const now = room.floor.get(id);
    return now.x !== x || now.y !== y || now.dir !== dir || Math.abs(now.z - z) > 0.006;
  });
const checked = (targets) => {
  const changed = changedOnly(targets);
  if (changed.length) checkPlan(changed);
  return changed;
};

// Everything picked goes as far as the furni that was dragged, and rises or falls with the floor under that one.
const dragged = (items, grabbed, [dx, dy]) => checked(plan(items, { x: grabbed.x, y: grabbed.y, w: 1, h: 1 }, [grabbed.x + dx, grabbed.y + dy]));

// The next direction a furni has, a quarter at least where that is known.
function nextDir({ id, dir }, known = directions(id)) {
  if (!known.length) return (dir + 2) % 8;
  const sorted = [...known].sort((a, b) => a - b);
  return sorted.find((each) => each > dir) ?? sorted[0];
}
const turned = (items) => checked(items.map((item) => ({ ...asItIs(item), dir: nextDir(item) })));

// Lines the furni up on the outermost one of a side, or puts all at the height of the first.
function aligned(items, side) {
  const boxes = items.map((item) => {
    const [w, h] = sizeOf(item.name, item.dir);
    return { item, w, h };
  });
  const left = Math.min(...boxes.map(({ item }) => item.x));
  const top = Math.min(...boxes.map(({ item }) => item.y));
  const right = Math.max(...boxes.map(({ item, w }) => item.x + w));
  const bottom = Math.max(...boxes.map(({ item, h }) => item.y + h));
  const moved = {
    left: () => ({ x: left }),
    right: ({ w }) => ({ x: right - w }),
    top: () => ({ y: top }),
    bottom: ({ h }) => ({ y: bottom - h }),
    height: () => ({ z: items[0].z }),
  }[side];
  return checked(boxes.map((box) => ({ ...asItIs(box.item), ...moved(box) })));
}

Object.assign(ext.parts, { dragged, turned, aligned, nextDir });
