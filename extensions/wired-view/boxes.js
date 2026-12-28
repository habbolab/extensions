const ext = oc.extension();
const { kindOf, readBox, each, run, tick, stayWhile, work, room, titleOf, sizeOf } = ext.parts;

const KINDS = { trigger: "Trigger", selector: "Selector", condition: "Condition", addon: "Add-on", effect: "Effect", variable: "Variable" };
const FIRED = 30;

// What the boxes of this room use, as far as it was read.
const read = new Map();
const silent = new Set();
const fired = [];
let firings = 0;
const forget = () => {
  read.clear();
  silent.clear();
  fired.length = 0;
};

const floor = () => new Map((ext.game.room?.furni ?? []).filter((item) => !item.wall).map((item) => [item.id, item]));
const boxesIn = (items) => [...items.values()].filter((item) => kindOf(item.className));
const spotOf = ({ x, y, z, dir, className }) => {
  const [w, h] = sizeOf(className, dir);
  return { x, y, z, w, h };
};
const shortName = (name) => titleOf(name).replace(/^(?:ancient )?(?:wired|variable)\b[^:]*:\s*/i, "");

// The hotel answers for those who may see the wired of a room.
const canRead = () => Boolean(ext.game.engine?.roomEvents?.wiredMenu?.hasReadPermission);
const unread = (items = floor()) => boxesIn(items).map(({ id }) => id).filter((id) => !read.has(id) && !silent.has(id));

async function readAll(ids) {
  const here = ext.game.room?.id;
  if (!here || !ids.length || work.busy) return true;
  return run("Reading", ["Boxes"], async (step) => {
    const still = () => ext.game.room?.id === here && !room.leaving;
    stayWhile(still);
    await step("Boxes", ids.length);
    // Kept one by one, so the lines come while the rest is still being read.
    await each(ids, 6, async (id) => {
      const box = await readBox(id);
      if (!still()) return;
      if (box) read.set(id, [...new Set([...box.items, ...box.items2])]);
      else silent.add(id);
      tick();
    });
    return true;
  });
}

// The boxes the filter is on: every one, the picked one, or those on its tile.
function chosen(items, { show, box }) {
  const all = boxesIn(items);
  const picked = items.get(box);
  if (show === "all" || !picked) return all;
  return all.filter((item) => (show === "box" ? item.id === box : item.x === picked.x && item.y === picked.y));
}

// Notes that a box fired, and tells if it is one.
function note(id, items = floor()) {
  const item = items.get(id);
  if (!item || !kindOf(item.className)) return false;
  const again = fired[0]?.id === id;
  const times = again ? fired[0].times + 1 : 1;
  if (again) fired.shift();
  fired.unshift({ key: ++firings, id, name: shortName(item.className), tile: `${item.x}, ${item.y}`, time: new Date().toLocaleTimeString("en-GB"), times });
  fired.length = Math.min(fired.length, FIRED);
  return true;
}

Object.assign(ext.parts, { KINDS, read, silent, fired, forget, floor, boxesIn, spotOf, shortName, canRead, unread, readAll, chosen, note });
