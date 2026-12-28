const ext = oc.extension();
const { turn, send, ask, each, gate, room, rows, heightAt, watchRoom, hotel, furni, wallFurni, nameOf, titleOf, tilesOf, isMember, sleep, posterOffer, NOTE } = ext.parts;

const LATE = 4000;
const CLUB = "Only for Builders Club members";
const PASSED = 500;
const FLOOR = 10;
const WALL = 20;

// Your own furni that is not in a room.
const inventory = { floor: new Map(), wall: new Map(), ready: false };
async function readInventory() {
  Object.assign(inventory, { floor: new Map(), wall: new Map(), ready: false });
  await turn("other");
  await new Promise((done, failed) => {
    const seen = new Set();
    const off = ext.packets.intercept("in", "FurniList", ({ values }) => {
      if (seen.has(values.fragmentNo)) return;
      seen.add(values.fragmentNo);
      const list = values.furniFragment;
      for (const item of list?.getValues ? list.getValues() : (list?.values?.() ?? Object.values(list ?? {}))) {
        if (item.isRented) continue;
        const onWall = item.itemType === "I";
        const name = nameOf(item.itemTypeId, onWall);
        const map = onWall ? inventory.wall : inventory.floor;
        if (!map.has(name)) map.set(name, []);
        map.get(name).push({ id: item.itemId, state: String(item.stuffData?.getLegacyString?.() ?? ""), full: Number(item.stuffData?.contentsCount ?? 0) > 0 });
      }
      if (seen.size >= values.totalFragments) finish();
    });
    const late = ext.setTimeout(() => finish(new Error("Your inventory did not come")), 15_000);
    const finish = (error) => {
      off();
      late();
      inventory.ready = !error;
      if (error) failed(error);
      else done();
    };
    oc.send(ext.game.room ? "RequestFurniInventory" : "RequestFurniInventoryWhenNotInRoom");
  });
  return inventory;
}
const ownOf = (name, wall = false) => (wall ? inventory.wall : inventory.floor).get(name) ?? [];
// A chest with something in it stays where it is.
const takeOwn = (name, wall, { id, wanted = () => true } = {}) => {
  const own = ownOf(name, wall);
  const same = own.findIndex((item) => Math.abs(item.id) === id);
  const at = same < 0 ? own.findIndex((item) => !item.full && wanted(item)) : same;
  return at < 0 ? null : own.splice(at, 1)[0];
};

// Builders Club blocks that came in fixed colours are gone. The ones that took their place have the same shape, and a colour of their own.
const COLORED = /^(bc_\w+)\*\d+$/;
const WHITE = 0xffffff;
const parts = (color) => [color >> 16, (color >> 8) & 255, color & 255];
function nearest(color, allowed) {
  if (!allowed.length || allowed.includes(color)) return color;
  const size = (each) => Math.hypot(...parts(each)) || 1;
  const apart = (each) => Math.hypot(...parts(each).map((value, at) => value / size(each) - parts(color)[at] / size(color)));
  return allowed.reduce((best, each) => (apart(each) < apart(best) ? each : best));
}
function modern(item) {
  const [, base] = COLORED.exec(item.name) ?? [];
  const name = `${base}_recolorable`;
  if (!base || !furni(name)) return item;
  const old = furni(item.name)?.colours ?? [];
  const color = [...old].find((each) => each !== WHITE) ?? WHITE;
  const allowed = oc.class("RecolorableFurniturePalette")?.getColors(ext.game.engine.catalog, name) ?? [];
  const [r, g, b] = parts(nearest(color, allowed));
  return { ...item, name, was: item.name, map: { r, g, b } };
}

const SCORES = { 1: "alltime", 2: "daily", 3: "weekly", 4: "monthly" };
const extraOf = ({ name, map }) => {
  const [base, color] = name.split("*");
  if (base.startsWith("highscore_")) return `${base.slice(10)},${SCORES[color] ?? "alltime"}`;
  if (map?.r !== undefined && base.includes("recolorable")) return `${map.r},${map.g},${map.b}`;
  return "";
};
const offerOf = (item, wall) => {
  if (wall && item.name.split("*")[0] === "poster") return posterOffer(item.state, hotel());
  const offer = (wall ? wallFurni(item.name) : furni(item.name))?.bcOfferId;
  return offer > 0 ? offer : null;
};

// Sends furni into the room and finds out which id each one got: the hotel answers with what was added, not to whom.
// It answers in order, so what is still open when a later one arrives was refused.
class Placer {
  constructor() {
    this.open = [];
    this.late = [];
    this.twice = new Set();
    this.taken = new Set(room.floor.keys());
    this.room = room.id;
    this.stops = [
      watchRoom((type, item) => (type === "add" || type === "wall") && this.arrived(type === "wall", item)),
      ext.packets.intercept("in", "NotificationDialog", (message) => {
        const { type, parameters } = message.values;
        if (!/placement|builders_club/.test(type)) return;
        message.block();
        const why = /([a-z_]+)\W*$/.exec(String(parameters?.getValue?.("message") || type))?.[1] ?? type;
        this.refuse(why.replaceAll("_", " "));
      }),
    ];
  }
  close() {
    this.stops.forEach((stop) => stop());
  }
  // A refusal does not say of what, but it is of the oldest one that is open.
  refuse(why) {
    const [entry] = this.open;
    if (!entry) return;
    entry.why.text = why[0].toUpperCase() + why.slice(1);
    this.settle(entry, null);
  }
  // What is in another room is never one of those that were placed, also when it looks the same.
  get gone() {
    return room.id !== this.room || room.leaving;
  }
  arrived(wall, item) {
    if (this.gone) return;
    const at = this.open.findIndex((each) => each.wall === wall && each.type === item.type && (wall ? each.at === item.at : each.x === item.x && each.y === item.y));
    if (at < 0) return this.surplus(wall, item);
    const found = this.open[at];
    for (const each of this.open.slice(0, at)) if (found.since - each.since > PASSED) this.settle(each, null);
    this.taken.add(item.id);
    this.settle(found, item.id);
  }
  // One that was given up on and placed again, and came after all.
  surplus(wall, item) {
    const at = this.late.findIndex((each) => !wall && !each.wall && each.type === item.type && each.x === item.x && each.y === item.y);
    if (at < 0 || this.taken.has(item.id)) return;
    this.late.splice(at, 1);
    this.taken.add(item.id);
    this.twice.add(item.id);
  }
  settle(entry, id) {
    const at = this.open.indexOf(entry);
    if (at < 0) return;
    this.open.splice(at, 1);
    entry.late();
    entry.done(id);
  }
  async drop(entry, message, why) {
    await turn("place");
    return new Promise((done) => {
      const late = ext.setTimeout(() => {
        this.late.push(mine);
        this.settle(mine, null);
      }, LATE);
      const mine = { ...entry, since: Date.now(), done, late, why };
      this.open.push(mine);
      oc.send(...message);
    });
  }
  // An answer that came too late for the first try.
  stray({ name, x, y }) {
    if (this.gone) return null;
    const type = furni(name)?.id;
    for (const item of room.floor.values()) if (item.type === type && item.x === x && item.y === y && !this.taken.has(item.id)) {
      this.taken.add(item.id);
      this.late = this.late.filter((each) => each.type !== type || each.x !== x || each.y !== y);
      return item.id;
    }
    return null;
  }
  async floor(item, sources) {
    const found = furni(item.name);
    if (!found) return { why: "This hotel does not have it" };
    const club = !item.name.startsWith("bc_") || isMember();
    const why = { text: club ? "You have none" : CLUB };
    for (const source of sources) {
      if (source === "club" && !club) continue;
      for (let at = 0; at < 2; at++) {
        const before = why.text;
        const own = source === "own" ? takeOwn(item.name, false, item) : null;
        const offer = source === "club" ? offerOf(item) : null;
        if (!own && !offer) break;
        const message = own ? ["PlaceObject", own.id, FLOOR, "", item.x, item.y, item.dir] : ["BuildersClubPlaceRoomItem", -1, offer, extraOf(item), item.x, item.y, item.dir, true];
        const id = (await this.drop({ wall: false, type: found.id, x: item.x, y: item.y }, message, why)) ?? this.stray(item);
        if (id) return { id };
        if (own) ownOf(item.name).push(own);
        if (why.text !== before) break;
        why.text = "Refused";
      }
    }
    return { why: why.text };
  }
  async wall(item, sources) {
    const found = wallFurni(item.name);
    if (!found) return { why: "This hotel does not have it" };
    const why = { text: "You have none" };
    if (NOTE.test(item.name)) {
      const pad = ownOf(item.name, true)[0] ?? [...inventory.wall].find(([name, own]) => NOTE.test(name) && own.length)?.[1][0];
      if (!pad) return { why: "You have no sticky notes" };
      const id = await this.drop({ wall: true, type: found.id, at: item.at }, ["PlacePostIt", pad.id, item.at], why);
      return id ? { id } : { why: why.text === "You have none" ? "Refused" : why.text };
    }
    for (const source of sources) {
      const own = source === "own" ? takeOwn(item.name, true, { id: item.id, ...(item.name === "poster" && { wanted: ({ state }) => state === item.state }) }) : null;
      const offer = source === "club" ? offerOf(item, true) : null;
      if (!own && !offer) continue;
      const message = own ? ["PlaceObject", own.id, WALL, item.at, 0, 0, 0] : ["BuildersClubPlaceWallItem", -1, offer, item.name === "poster" ? item.state : "", item.at, true];
      const id = await this.drop({ wall: true, type: found.id, at: item.at }, message, why);
      if (id) return { id };
      if (own) ownOf(item.name, true).push(own);
      if (why.text === "You have none") why.text = "Refused";
    }
    return { why: why.text };
  }
}

// Stacking tiles let furni be put on anything.
const TILES = [["tile_stackmagic8x8", 8, 8, 0], ["tile_stackmagic6x6", 6, 6, 0], ["tile_stackmagic4x4", 4, 4, 0], ["tile_stackmagic2", 2, 2, 0], ["tile_stackmagic1", 2, 1, 0], ["tile_stackmagic1", 1, 2, 2], ["tile_stackmagic", 1, 1, 0]];
const STACKING = new Set(TILES.map(([name]) => name));
const key = (x, y) => `${x} ${y}`;
// Covers the tiles with as few stacking tiles as it can. A big one has to be on tiles of one height, half of them wanted.
function cover(wanted, map, covered = new Set()) {
  const found = [];
  const spots = [...wanted].map((each) => each.split(" ").map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [name, w, h, dir] of TILES)
    for (const [x, y] of spots) {
      if (covered.has(key(x, y))) continue;
      const height = heightAt(x, y, map);
      const under = Array.from({ length: w * h }, (_, at) => [x + (at % w), y + Math.floor(at / w)]);
      if (height === null || under.some(([a, b]) => heightAt(a, b, map) !== height || covered.has(key(a, b)))) continue;
      if (under.filter(([a, b]) => wanted.has(key(a, b))).length * 2 < under.length) continue;
      under.forEach(([a, b]) => covered.add(key(a, b)));
      found.push({ name, x, y, dir, under });
    }
  return found;
}
async function layCarpet(placer, wanted, height, laid) {
  const map = rows();
  const carpet = new Set();
  const lay = async (list) => {
    const bare = new Set();
    await each(list, 5, async (tile) => {
      const { id } = await placer.floor(tile, ["club", "own"]);
      if (!id) return tile.under.forEach(([x, y]) => bare.add(key(x, y)));
      carpet.add(id);
      laid?.(id);
      if (height) await setHeight(id, height);
    });
    return bare;
  };
  const bare = await lay(cover(wanted, map));
  if (bare.size) await lay([...bare].filter((each) => wanted.has(each)).map((each) => each.split(" ").map(Number)).map(([x, y]) => ({ name: "tile_stackmagic", x, y, dir: 0, under: [[x, y]] })));
  return carpet;
}
const setHeight = (id, z) => ask("height", "SetCustomStackingHeight", [[id, Math.round(z * 100)]], "ObjectUpdate", { where: ({ values }) => values.data?.id === id, tries: 2 }).catch(() => null);

// Only what is still the same furni as when it was asked: another room can have one with that number.
async function pickUp(ids, seen) {
  const left = new Set(ids);
  const names = new Map([...left].map((id) => [id, room.floor.get(id)?.name]));
  for (let at = 0; at < 4 && left.size; at++) {
    for (const id of left) {
      await gate();
      if (names.get(id) && room.floor.get(id)?.name === names.get(id)) await send("pickup", "PickupObject", id, FLOOR, true);
    }
    for (let wait = 0; wait < 15 && [...left].some((id) => room.floor.has(id)); wait++) await sleep(100);
    await gate();
    for (const id of [...left]) if (!room.floor.has(id)) {
      left.delete(id);
      seen?.();
    }
  }
  return left;
}

Object.assign(ext.parts, { inventory, readInventory, ownOf, offerOf, Placer, modern, STACKING, cover, layCarpet, setHeight, pickUp, tileKey: key });
