const ext = oc.extension();
const { work, tick, problem, each, room, data, furni, sizeOf, tilesOf, tileKey, titleOf, heightAt, isMember, readInventory, inventory, ownOf, offerOf, modern, setAltitude, askTile, askArea, agree, here, inRoom, count, tall, heightOf, round, TOO_HIGH, job, onCarpet, remember, forget, where } = ext.parts;

const WIDTH = 8;
const inClub = (name) => (!name.startsWith("bc_") || isMember()) && modern({ name }).name === name && Boolean(offerOf({ name }));
// All furni you can place: what you have, and what Builders Club has.
function choices() {
  const club = (data()?.getAllFloorItemDatas() ?? []).filter(({ bcOfferId }) => bcOfferId > 0).map(({ fullName }) => fullName).filter(inClub);
  const lent = new Set(club);
  return [...new Set([...inventory.floor.keys(), ...club])]
    .filter((name) => furni(name))
    .map((name) => ({ name, title: titleOf(name), own: ownOf(name).filter(({ full }) => !full).length, club: lent.has(name), size: sizeOf(name).join(" x ") }))
    .sort((a, b) => (b.own > 0) - (a.own > 0) || a.title.localeCompare(b.title));
}
// The first colour of a block that can have more.
const colourOf = (name) => {
  if (!/^bc_.*recolorable/.test(name)) return undefined;
  const [first = 0xffffff] = oc.class("RecolorableFurniturePalette")?.getColors(ext.game.engine.catalog, name) ?? [];
  return { r: first >> 16, g: (first >> 8) & 255, b: first & 255 };
};
// Where the furni goes in an area, next to each other.
function spotsIn({ x, y, w, h }, [across, down]) {
  const spots = [];
  for (let b = y; b + down <= y + h; b += down) for (let a = x; a + across <= x + w; a += across) spots.push([a, b]);
  return spots;
}
const free = (spot, name, dir) => tilesOf({ name, x: spot[0], y: spot[1], dir }).every(([x, y]) => heightAt(x, y) !== null && !(x === room.door?.x && y === room.door?.y));

async function build({ name, amount, step: apart, from, dir }, spots, step) {
  const entry = remember({ title: titleOf(name), placed: [] });
  const map = colourOf(name);
  const make = ([x, y], z = null) => ({ name, x, y, z, dir, map });
  const base = new Map(spots.map((spot) => [String(spot), Math.max(...tilesOf(make(spot)).map(([x, y]) => heightOf(x, y)))]));
  const tiles = new Set(spots.flatMap((spot) => tilesOf(make(spot))).filter(([x, y]) => amount > 1 || heightOf(x, y) !== heightAt(x, y)).map(([x, y]) => tileKey(x, y)));
  try {
    await onCarpet(step, tiles, Math.min(...base.values()), async (placer) => {
      const again = [];
      const sources = from === "own" ? ["own", "club"] : ["club", "own"];
      const place = async (item, sure = true) => {
        const { id, why } = await placer.floor(item, sources);
        if (!id) return void (sure ? problem(titleOf(name), why, where(item)) : again.push(item));
        entry.placed.push({ id, name });
        if (Math.abs(room.floor.get(id).z - item.z) > 0.006 && !(await setAltitude(id, item.z))) problem(titleOf(name), "Its height was not taken", where(item));
        tick();
        return id;
      };
      await step("Furni", spots.length * amount);
      // The first one tells how high they are.
      const first = await place(make(spots[0], base.get(String(spots[0]))));
      if (!first) throw new Error(work.problems.at(-1).why);
      const high = apart ?? tall.get(first) ?? 0;
      const rest = Array.from({ length: amount }, (_, level) => spots.map((spot) => make(spot, round(base.get(String(spot)) + level * high)))).flat().slice(1);
      if (rest.some(({ z }) => z > TOO_HIGH)) throw new Error(`Higher than ${TOO_HIGH} is not possible`);
      await each(rest, WIDTH, (item) => place(item, false));
      await each(again, 1, (item) => place(item));
    });
  } finally {
    if (!entry.placed.length) forget(entry);
  }
}
async function stack({ name, amount, where: spread, from, dir = 0, step }) {
  const same = await here();
  if (!furni(name)) throw new Error("Pick a furni first");
  if (!(Number.isInteger(amount) && amount > 0 && amount <= 500)) throw new Error("A number is from 1 to 500");
  if (step !== null && !(step >= 0 && step <= TOO_HIGH)) throw new Error(`A height is from 0 to ${TOO_HIGH}`);
  const wanted = spread === "area" ? spotsIn(await askArea(), sizeOf(name, dir)) : [await askTile("Click the tile it goes on")];
  same();
  const spots = wanted.filter((spot) => free(spot, name, dir));
  if (!spots.length) throw new Error("It does not fit there");
  await readInventory().catch(() => {});
  const total = spots.length * amount;
  const own = ownOf(name).filter(({ full }) => !full).length;
  if (!inClub(name) && own < total) throw new Error(`You have ${count(own)}, and this takes ${count(total)}`);
  if (total > 1) await agree(`Place ${count(total)} times ${titleOf(name)} ${inRoom()}?`, "Place");
  same();
  await job("Placing", ["Stacking tiles", "Furni", "Clean up"], (next) => build({ name, amount, step, from, dir }, spots, next));
}

Object.assign(ext.parts, { choices, colourOf, stack, spotsIn });
