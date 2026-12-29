const ext = oc.extension();
const { room, each, furni, wallFurni, titleOf, hotel, isMember, kindOf, readBoxes, readVariables, freshInventory, inventory, ownOf, offerOf, modern } = ext.parts;

const LENGTH = { place: 0.17, height: 0.08, box: 0.45, variable: 0.9, extra: 25 };
// About how long building takes, in seconds.
const timeOf = (record, { wired = true } = {}) => {
  const boxes = record.wired?.boxes ?? [];
  const variables = boxes.filter(({ kind }) => kind === "variable").length;
  return LENGTH.extra + (record.floor.length + record.wall.length) * LENGTH.place + record.floor.length * LENGTH.height + (wired ? boxes.length * LENGTH.box + variables * LENGTH.variable : 0);
};

// What a copy needs, and what there is of it.
async function availability(record, { walls = true, fresh = false } = {}) {
  if (fresh || !inventory.ready) await freshInventory();
  const wanted = new Map();
  const add = (item, wall) => {
    const key = `${wall} ${item.name}${wall && item.name === "poster" ? ` ${item.state}` : ""}`;
    const row = wanted.get(key) ?? { key, name: item.name, wall, item, needed: 0 };
    row.needed++;
    wanted.set(key, row);
  };
  record.floor.forEach((item) => add(modern(item), false));
  if (walls) record.wall.forEach((item) => add(item, true));
  const rows = [...wanted.values()].map((row) => {
    const { name, wall, item, needed } = row;
    const known = Boolean(wall ? wallFurni(name) : furni(name));
    const own = ownOf(name, wall).filter(({ full, state }) => !full && (!wall || name !== "poster" || state === item.state)).length;
    const club = known && Boolean(offerOf(item, wall)) && (!name.startsWith("bc_") || isMember());
    return { ...row, title: titleOf(name, wall), known, own, club, missing: club ? 0 : Math.max(0, needed - own) };
  });
  return rows.sort((a, b) => b.missing - a.missing || b.needed - a.needed || a.title.localeCompare(b.title));
}

const PICKS = 100;
// Boxes that do nothing until a furni is picked. Others can do with the one of the trigger, or with none.
const PICKY = /^wf_(trg_(walks_on_furni|walks_off_furni|click_furni|state_changed|stuff_state|recv_signal)|cnd_(not_)?trggrer_on(_frn)?|cnd_(not_)?(match_snap(shot)?|furnis_hv_avtrs)|act_(toggle_state|match_to_sshot|move_rotate|teleport_to|set_altitude|send_signal))$/;
const spotOf = ({ x, y }) => `${x} ${y}`;
const isOwn = (id) => id !== "0" && id !== "n" && !/^[-~s]/.test(id);
// What is wrong with the wired of a room. The boxes come as they were read, the furni by id, the variables by id.
function problemsOf(boxes, floor, variables, wall = new Map()) {
  const found = [];
  const say = (box, why) => found.push({ ...box, why, x: floor.get(box.id)?.x, y: floor.get(box.id)?.y });
  const stacks = Map.groupBy ? Map.groupBy(boxes, ({ id }) => spotOf(floor.get(id) ?? {})) : boxes.reduce((map, box) => map.set(spotOf(floor.get(box.id) ?? {}), [...(map.get(spotOf(floor.get(box.id) ?? {})) ?? []), box]), new Map());
  const heard = new Set(boxes.filter(({ name }) => name === "wf_act_send_signal").flatMap(({ items }) => items));
  for (const box of boxes) {
    const gone = [...box.items, ...box.items2].filter((id) => !floor.has(id) && !wall.has(-id)).length;
    if (gone) say(box, `Picks ${gone} furni that ${gone === 1 ? "is" : "are"} gone`);
    else if (PICKY.test(box.name) && box.furniFrom[0] === PICKS && !box.items.length) say(box, "No furni is picked");
    if (variables.size && box.name !== "wf_var_reference" && box.vars.some((id) => isOwn(id) && !variables.has(id))) say(box, "Its variable is gone");
    if (box.name === "wf_trg_recv_signal" && box.items.length && !box.items.some((id) => heard.has(id))) say(box, "Nothing sends to it");
  }
  for (const stack of stacks.values()) {
    const [triggers, effects] = ["trigger", "effect"].map((kind) => stack.filter((box) => box.kind === kind));
    if (triggers.length && !effects.length) say(triggers[0], "No effect in its stack");
    if (effects.length && !triggers.length) say(effects[0], "No trigger in its stack");
  }
  return found;
}
async function readRoomWired({ seen, missed } = {}) {
  const ids = [...room.floor.values()].filter(({ name }) => kindOf(name)).map(({ id }) => id);
  const boxes = await readBoxes(ids, { seen, missed });
  const variables = boxes.length ? await readVariables().catch(() => new Map()) : new Map();
  return { room: room.id, at: Date.now(), boxes: boxes.map((box) => ({ ...box, x: room.floor.get(box.id)?.x, y: room.floor.get(box.id)?.y })), variables, problems: problemsOf(boxes, room.floor, variables, room.wall) };
}

Object.assign(ext.parts, { timeOf, availability, problemsOf, readRoomWired });
