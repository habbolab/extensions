const ext = oc.extension();
const { ask, sleep, room, rows, sameFloor, enter, heightAt, tilesOf, tileKey, isMember, agree, here, inRoom, count, job } = ext.parts;

const TILE = { used: "#5cb56a", bare: "#dcd7c9", door: "#d9822b" };
// The tiles with something on them, the door, and as many around them as asked.
function inUse(around = 0) {
  const spots = [...room.floor.values()].flatMap(tilesOf);
  for (const { x, y } of ext.game.room?.users ?? []) spots.push([x, y]);
  if (room.door) spots.push([room.door.x, room.door.y]);
  const used = new Set();
  for (const [x, y] of spots) for (let b = y - around; b <= y + around; b++) for (let a = x - around; a <= x + around; a++) if (heightAt(a, b) !== null) used.add(tileKey(a, b));
  return used;
}
function cutDown(around = 0) {
  const map = rows();
  const used = inUse(around);
  const kept = map.map((row, y) => [...row].map((tile, x) => (used.has(tileKey(x, y)) ? tile : "x")).join(""));
  const tiles = map.join("").replace(/x/g, "").length;
  return { map: kept.join("\r"), used, tiles, gone: tiles - used.size };
}

async function setFloor(map) {
  const refused = ext.packets.waitFor("in", "NotificationDialog", { timeout: 9000, where: ({ values }) => /floor/.test(values.type) }).then(({ values }) => new Error(`The floor was refused: ${values.parameters?.getValue?.("message") ?? values.type}`), () => null);
  const { door, walls } = room;
  const { id } = room;
  const fresh = ask("other", "UpdateFloorProperties", [map, door.x, door.y, door.dir ?? 2, walls.wall ?? 0, walls.floor ?? 0, room.wallHeight ?? -1], "Objects", { timeout: 9000, tries: 1 }).catch(() => null);
  const answer = await Promise.race([fresh, refused.then((error) => error ?? fresh)]);
  if (answer instanceof Error) throw answer;
  await sleep(800);
  if (!sameFloor(room.map, map)) await enter(id);
  if (!sameFloor(room.map, map)) throw new Error("The hotel did not take the floor");
}
const mayCut = () => (!ext.game.room?.isOwner ? "Only the owner can change the floor" : isMember() ? "" : "Only for Builders Club members");

const before = new Map();
async function change(map, question, yes) {
  const same = await here();
  const no = mayCut();
  if (no) throw new Error(no);
  await agree(question, yes);
  same();
  const { id, map: now } = room;
  if (await job("Changing the floor", ["Floor"], () => setFloor(map))) before.set(id, now);
}
async function cutFloor(around) {
  await here();
  const { map, tiles, gone } = cutDown(around);
  if (!gone) throw new Error("All tiles are in use");
  await change(map, `Take ${count(gone)} of the ${count(tiles)} tiles away ${inRoom()}?${room.wall.size ? ` ${count(room.wall.size)} on the wall can move.` : ""}`, "Take away");
}
async function floorBack() {
  const map = before.get(room.id);
  if (!map) throw new Error("There is nothing to put back");
  await change(map, `Put the floor back as it was ${inRoom()}?`, "Put back");
  if (sameFloor(room.map, map)) before.delete(room.id);
}
const floorText = () => rows().join("\n");

// The floor from above. Only the part that has tiles.
function floorPicture(width, height, { map = room.map, used = null } = {}) {
  const spots = map.split("\r").flatMap((row, y) => [...row].flatMap((tile, x) => (tile === "x" || tile === "" ? [] : [[x, y]])));
  if (!spots.length) return "";
  const range = (at) => [Math.min(...spots.map((spot) => spot[at])), Math.max(...spots.map((spot) => spot[at]))];
  const [[left, right], [top, bottom]] = [range(0), range(1)];
  const size = Math.max(1, Math.min(18, Math.floor(Math.min((width - 8) / (right - left + 1), (height - 8) / (bottom - top + 1)))));
  const paper = Object.assign(document.createElement("canvas"), { width, height });
  const pen = paper.getContext("2d");
  const [offX, offY] = [Math.floor((width - size * (right - left + 1)) / 2), Math.floor((height - size * (bottom - top + 1)) / 2)];
  for (const [x, y] of spots) {
    pen.fillStyle = x === room.door?.x && y === room.door?.y ? TILE.door : used?.has(tileKey(x, y)) ? TILE.used : TILE.bare;
    pen.fillRect(offX + (x - left) * size, offY + (y - top) * size, size > 3 ? size - 1 : size, size > 3 ? size - 1 : size);
  }
  return paper.toDataURL("image/png");
}

Object.assign(ext.parts, { cutDown, cutFloor, floorBack, canFloorBack: () => before.has(room.id), mayCut, floorText, floorPicture });
