const ext = oc.extension();

const SAME = 0.02;
const round = (z) => Math.round(z * 100) / 100;
// Stacking tiles are tools, not part of what is built.
const TOOL = /^tile_stackmagic/;

// Where each furni of a saved room or section goes, from the bottom up. `spot` is the tile its first corner goes on,
// `renamed(item)` the furni as it is made now, `height(x, y)` how high the floor is here.
function stepsOf(record, spot, { renamed, height }) {
  const floor = record.floor.filter(({ name }) => !TOOL.test(name));
  if (!floor.length) return [];
  const anchor = cornerOf(record);
  const [x, y] = spot ?? [anchor.x, anchor.y];
  const saved = record.base ?? floorOf(record.map, anchor.x, anchor.y) ?? Math.floor(Math.min(...floor.map(({ z }) => z)));
  const rise = (height(x, y) ?? saved) - saved;
  return floor
    .map((item) => ({ name: renamed(item).name, x: item.x - anchor.x + x, y: item.y - anchor.y + y, z: round(item.z + rise), dir: item.dir }))
    .sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x)
    .map((step, key) => ({ ...step, key }));
}
const cornerOf = ({ area, floor }) => area ?? { x: Math.min(...floor.map(({ x }) => x)), y: Math.min(...floor.map(({ y }) => y)) };
const floorOf = (map, x, y) => {
  const tile = map?.split("\r")[y]?.[x];
  return !tile || tile === "x" ? null : parseInt(tile, 36);
};

// Which steps are done, from the furni that stand in the room. Each furni counts for one step.
//   turns(step, dir) tells if a furni that faces `dir` looks as the step wants it
function match(steps, furni, turns = (step, dir) => dir === step.dir) {
  const spots = new Map();
  for (const item of furni) {
    const key = `${item.name} ${item.x} ${item.y}`;
    spots.set(key, [...(spots.get(key) ?? []), item]);
  }
  const used = new Set();
  const take = (step, fits) => {
    const found = spots.get(`${step.name} ${step.x} ${step.y}`)?.find((item) => !used.has(item) && fits(item));
    if (found) used.add(found);
    return found;
  };
  const level = (step) => (item) => Math.abs(item.z - step.z) < SAME;
  const done = steps.map((step) => Boolean(take(step, (item) => level(step)(item) && turns(step, item.dir))));
  // What stands on the right tile and is not right yet. One at the right height goes first to the step it is for.
  const turned = steps.map((step, at) => !done[at] && take(step, level(step)));
  return steps.map((step, at) => {
    if (done[at] || turned[at]) return { done: done[at], wrong: turned[at] ? "Turn it" : "" };
    const near = take(step, () => true);
    return { done: false, wrong: near ? `At height ${round(near.z)}, not ${step.z}` : "" };
  });
}

Object.assign(ext.parts, { stepsOf, match, cornerOf });
