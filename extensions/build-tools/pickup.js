const ext = oc.extension();
const { tick, problem, gate, send, sleep, room, titleOf, pickUp, askArea, agree, here, touches, inRoom, count, job, where } = ext.parts;

const WALL = 20;
const isMine = ({ owner }) => owner === ext.game.me?.id;
const OWNERS = { all: () => true, mine: isMine, others: (item) => !isMine(item) };
const inIt = (owners = "all") => [...room.floor.values(), ...[...room.wall.values()].map((item) => ({ ...item, wall: true }))].filter(OWNERS[owners]);
// The furni in the room, counted by name.
function groups(owners) {
  const found = new Map();
  for (const item of inIt(owners)) {
    const key = `${item.wall ? "wall" : "floor"} ${item.name}`;
    const group = found.get(key) ?? { key, name: item.name, wall: Boolean(item.wall), type: item.type, title: titleOf(item.name, item.wall), count: 0, mine: 0 };
    group.count++;
    if (isMine(item)) group.mine++;
    found.set(key, group);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

async function takeWall(items) {
  const left = new Set(items.map(({ id }) => id));
  const standing = ({ id, name }) => room.wall.get(id)?.name === name;
  for (let at = 0; at < 4 && left.size; at++) {
    for (const item of items) {
      await gate();
      if (left.has(item.id) && standing(item)) await send("pickup", "PickupObject", item.id, WALL, true);
    }
    for (let wait = 0; wait < 15 && [...left].some((id) => room.wall.has(id)); wait++) await sleep(100);
    await gate();
    for (const id of [...left]) if (!room.wall.has(id)) {
      left.delete(id);
      tick();
    }
  }
  return left;
}
async function take(items) {
  const [walls, floor] = [items.filter(({ wall }) => wall), items.filter(({ wall }) => !wall)];
  await job("Picking up", ["Furni"], async (step) => {
    await step("Furni", items.length);
    const left = [...(await pickUp(floor.map(({ id }) => id), tick)), ...(await takeWall(walls))];
    for (const item of items) if (left.includes(item.id)) problem(titleOf(item.name, item.wall), isMine(item) ? "Could not be picked up" : "Is not yours", item.wall ? "wall" : where(item));
  });
}
// Everything of one kind, or of every kind, in the room or in an area.
async function clear({ key = null, owners = "all", area = false }) {
  const same = await here();
  const spot = area ? await askArea() : null;
  same();
  const items = inIt(owners).filter((item) => (!key || key === `${item.wall ? "wall" : "floor"} ${item.name}`) && (!spot || (!item.wall && touches(spot)(item))));
  if (!items.length) throw new Error("There is no such furni there");
  const others = items.filter((item) => !isMine(item)).length;
  const what = key ? `${count(items.length)} times ${titleOf(items[0].name, items[0].wall)}` : `${count(items.length)} furni`;
  await agree(`Pick up ${what} ${inRoom()}?${["", " One of them is not yours."][others] ?? ` ${count(others)} of them are not yours.`}`, "Pick up");
  same();
  await take(items);
}

Object.assign(ext.parts, { groups, clear, isMine });
