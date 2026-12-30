const ext = oc.extension();
const { run, tick, problem, sleep, gate, each, ask, send, room, rows, sameFloor, heightAt, enter, whole, stay, rights, hotel, furni, titleOf, tilesOf, isMember, kindOf, SNAPSHOTS, NAMED, readBox, readBoxes, saveBox, sameBox, readObject, setObject, setAltitude, setState, moveTo, MAKE, TAKE, between, Names, store, readInventory, inventory, Placer, modern, STACKING, layCarpet, setHeight, pickUp, tileKey, usedBy, SHARED, NOTE, where, variablesHere, Stopped, pairsOf } = ext.parts;

const STEPS = ["Room", "Backup", "Stacking tiles", "Furni", "Heights", "States", "Wall items", "Variables", "Wired windows", "Wired", "Settings", "Links and bots", "Check", "Clean up"];
const DISABLER = "conf_wired_disable";
const BLOCKS = ["bc_block_glass*11", "wf_box"];
const CONTRACT = /^wf_contract_/;
const HIDDEN = 3;
const ROOM = -10;
const BIG = 64;
// Numbers of furni from here on are of Builders Club, which gives them back when they are picked up.
const LENT = 2147418112;
const STILL = /^(conf_area_hide|conf_invis_control|conf_wired_disable|wf_antenna\d)$/;
const FLOOR_AREA_LIMIT = 3025;

// The window and a build can ask for it at the same time, and two answers at once would count everything twice.
let coming = null;
const freshInventory = () => (coming ??= readInventory().finally(() => (coming = null)));

const number = (state) => (/^-?\d+$/.test(String(state ?? "")) ? Number(state) : null);

// Tiles added at the end of the floor for while it builds: one to stand on and one to work on.
function withSpots(map, count) {
  const grid = map.split("\r").map((row) => [...row]);
  const width = Math.max(...grid.map((row) => row.length));
  for (const row of grid) while (row.length < width) row.push("x");
  const active = () => grid.reduce((sum, row) => sum + row.filter((tile) => tile !== "x").length, 0);
  if (active() + count <= FLOOR_AREA_LIMIT) {
    if (grid.length * (width + 1) <= FLOOR_AREA_LIMIT && width < BIG) {
      for (const row of grid) row.push("x");
    }
    if ((grid.length + 1) * grid[0].length <= FLOOR_AREA_LIMIT && grid.length < BIG) {
      grid.push(Array(grid[0].length).fill("x"));
    }
  }
  const spots = [];
  for (let y = grid.length - 1; y >= 0 && spots.length < count; y--)
    for (let x = grid[y].length - 1; x >= 0 && spots.length < count; x--) {
      if (grid[y][x] !== "x") continue;
      const next = [grid[y][x - 1], grid[y - 1]?.[x]].find((tile) => tile && tile !== "x");
      if (!next || spots.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 2)) continue;
      spots.push([x, y, next]);
    }
  for (const [x, y, tile] of spots) grid[y][x] = tile;
  return { map: grid.map((row) => row.join("")).join("\r"), spots: spots.map(([x, y]) => [x, y]) };
}
async function setFloor(map, door, walls = {}) {
  const floorGrid = map.split("\r").map((row) => [...row]);
  const floorWidth = Math.max(...floorGrid.map((row) => row.length));
  if (floorGrid.length * floorWidth > FLOOR_AREA_LIMIT) {
    throw new Error(`The floor area is too large (max ${FLOOR_AREA_LIMIT} tiles)`);
  }
  const refused = ext.packets.waitFor("in", "NotificationDialog", { timeout: 9000, where: ({ values }) => /floor/.test(values.type) }).then(({ values }) => new Error(`The floor was refused: ${values.parameters?.getValue?.("message") ?? values.type}`), () => null);
  const fresh = ask("other", "UpdateFloorProperties", [map, door.x, door.y, door.dir ?? 2, walls.wall ?? 0, walls.floor ?? 0, walls.tall ?? -1], "Objects", { timeout: 9000, tries: 1 }).catch(() => null);
  const answer = await Promise.race([fresh, refused.then((error) => error ?? fresh)]);
  if (answer instanceof Error) throw answer;
  await sleep(800);
  if (!sameFloor(room.map, map)) await enter(room.id);
  if (!sameFloor(room.map, map)) throw new Error("The hotel did not take the floor");
}

const USUAL = { description: "", password: "", maximumVisitors: 25, categoryId: 13, tags: [], tradeMode: 0, allowPets: true, allowFoodConsume: false, allowWalkThrough: true, hideWalls: false, wallThickness: 0, floorThickness: 0, whoCanMute: 0, whoCanKick: 0, whoCanBan: 0, chatFloodSensitivity: 1, leaveOnDoorTileEnabled: true, idleSleepEnabled: true, idleSleepTimeoutSeconds: 300, idleAutokickEnabled: true, idleAutokickTimeoutSeconds: 900, muteAllPets: false };
// A room that is built is always hidden.
async function saveSettings(id, name, { settings, walls } = {}) {
  const { roomModerationSettings: may = {}, chatSettings: chat = {}, ...known } = settings ?? {};
  const kept = Object.fromEntries(Object.keys(USUAL).map((key) => [key, known[key] ?? USUAL[key]]));
  const all = { ...kept, ...may, ...(chat.floodSensitivity !== undefined && { chatFloodSensitivity: chat.floodSensitivity }), hideWalls: walls?.hidden ?? kept.hideWalls, wallThickness: walls?.wall ?? kept.wallThickness, floorThickness: walls?.floor ?? kept.floorThickness, roomId: id, name, password: "", doorMode: HIDDEN };
  const answer = await ask("other", "SaveRoomSettings", [all], ["RoomSettingsSaved", "RoomSettingsSaveError"]);
  if (answer.name !== "RoomSettingsSaved") throw new Error("The room could not be hidden, so nothing was built");
}
const REFUSED_NAME = 4010;
async function makeRoom(record) {
  for (const name of [(record.title || "Room").slice(0, 25), `My room ${new Date().toISOString().slice(5, 16).replace("T", " ")}`]) {
    const answer = ext.packets.waitFor("in", ["FlatCreated", "GenericError"], { timeout: 15_000 });
    await send("other", "CreateFlat", name, "", record.model || "model_5", 13, 10, 0);
    const { values } = await answer.catch(() => ({ values: {} }));
    if (values.flatId) {
      await saveSettings(values.flatId, name, record);
      await enter(values.flatId);
      return values.flatId;
    }
    if (values.errorCode !== REFUSED_NAME) break;
  }
  throw new Error("The hotel did not make a room");
}

const often = (values) => {
  const times = new Map();
  for (const value of values) times.set(value, (times.get(value) ?? 0) + 1);
  return [...times].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
};
const shifted = (record, [dx, dy, dz]) => ({
  ...record,
  floor: record.floor.map((item) => ({ ...item, x: item.x + dx, y: item.y + dy, z: Math.round((item.z + dz) * 100) / 100 })),
  hides: Object.fromEntries(Object.entries(record.hides ?? {}).map(([id, values]) => [id, { ...values, ...("~110" in values && { "~110": values["~110"] + dx }), ...("~111" in values && { "~111": values["~111"] + dy }) }])),
});

// Shared variables of the copy are read from the room they are in, in place of made again.
function shareVariables(record) {
  const changed = new Set();
  const boxes = record.wired.boxes.map((box) => {
    if (!/^wf_var_(user|room)$/.test(box.name) || box.ints[0] !== SHARED || !box.variable) return box;
    changed.add(box.id);
    return { ...box, name: "wf_var_reference", ints: [0], vars: [box.variable] };
  });
  return { ...record, wired: { ...record.wired, boxes }, floor: record.floor.map((item) => (changed.has(item.id) ? { ...item, name: "wf_var_reference" } : item)) };
}

class Builder {
  constructor(record, { progress, options, shift = [0, 0, 0], step, spot }) {
    this.record = shifted(options.share && record.wired ? shareVariables(record) : record, shift);
    Object.assign(this, { source: record, progress, options, shift, step, spot });
    this.record = { ...this.record, floor: this.record.floor.map(modern) };
    this.ids = new Map(progress.ids);
    this.saved = new Set(progress.saved);
    this.items = new Map(this.record.floor.map((item) => [item.id, item]));
    this.boxes = options.wired ? (this.record.wired?.boxes ?? []).filter(({ id }) => this.items.has(id)) : [];
    this.used = usedBy(this.boxes);
    this.placer = new Placer();
    this.sources = options.from === "own" ? ["own", "club"] : ["club", "own"];
    this.carpet = new Set(progress.carpet);
    this.kinds = new Map();
    this.fresh = new Set();
  }
  close() {
    this.placer.close();
    this.keep(true);
  }
  // What is needed to go on after a stop, a crash or a reload.
  keep(now) {
    if (!now && Date.now() - (this.kept ?? 0) < 2500) return;
    this.kept = Date.now();
    Object.assign(this.progress, { ids: [...this.ids], saved: [...this.saved], carpet: [...this.carpet], at: Date.now() });
    store.put("builds", this.progress).catch(() => {});
  }
  here(id) {
    const now = this.ids.get(id);
    return now !== undefined && room.floor.has(now) ? now : null;
  }
  // When a room is put back, what stands there still is not touched.
  isMine(id) {
    return !this.options.back || this.fresh.has(Number(id));
  }
  from({ id }) {
    return this.options.back ? (id < LENT ? ["own", "club"] : ["club", "own"]) : this.sources;
  }
  link(old, now) {
    this.ids.set(old, now);
    this.placer.taken.add(now);
    this.keep();
  }

  async wiredOff() {
    if (!this.boxes.length && !this.options.quiet) return;
    const standing = [...room.floor.values()].find(({ name }) => name === DISABLER);
    if (standing) {
      if (number(standing.state) !== 1 && (await setState(standing.id, 1))) {
        this.progress.switched = standing.id;
        this.keep(true);
      }
      return;
    }
    const { id } = await this.placer.floor({ name: DISABLER, x: this.spot[0], y: this.spot[1], dir: 0 }, this.sources);
    if (!id || !(await setState(id, 1))) throw new Error("The wired of this room could not be switched off");
    this.disabler = id;
    this.progress.disabler = id;
    this.keep(true);
  }
  async wiredOn() {
    const id = this.disabler ?? this.progress.disabler;
    if (room.floor.has(this.progress.switched)) await setState(this.progress.switched, 0);
    if (id && room.floor.has(id)) await pickUp([id]);
    delete this.progress.disabler;
    delete this.progress.switched;
  }

  async lay() {
    const floor = this.record.floor.filter(({ id, name }) => !STACKING.has(name) && (this.here(id) === null || (this.options.moves && !this.options.back)));
    const wanted = new Set(floor.flatMap(tilesOf).filter(([x, y]) => heightAt(x, y) !== null).map(([x, y]) => tileKey(x, y)));
    if (this.boxes.some(({ name }) => NAMED.has(name))) wanted.add(tileKey(...this.spot));
    await this.step("Stacking tiles");
    this.level = often(floor.map(({ z }) => z));
    if (wanted.size) await layCarpet(this.placer, wanted, this.level, (id) => {
      this.carpet.add(id);
      this.keep();
    });
    this.keep(true);
  }

  async place() {
    const floor = this.record.floor.filter(({ id, name }) => !STACKING.has(name) && this.here(id) === null).sort((a, b) => a.z - b.z);
    await this.step("Furni", floor.length);
    const heights = [];
    const lift = (item, id) => {
      this.link(item.id, id);
      this.fresh.add(item.id);
      if (Math.abs(room.floor.get(id).z - item.z) > 0.006) {
        const lifted = setAltitude(id, item.z);
        lifted.catch(() => {});
        heights.push(lifted);
      }
    };
    const again = [];
    await each(floor, 8, async (item) => {
      const { id } = await this.placer.floor(item, this.from(item));
      if (id) lift(item, id);
      else again.push(item);
      if (id) tick();
    });
    await each(again, 4, async (item) => {
      let { id, why } = await this.placer.floor(item, this.from(item));
      if (!id) {
        problem(titleOf(item.name), why, where(item));
        if (this.options.missing === "block" || this.used.has(item.id)) for (const name of BLOCKS) id ??= (await this.placer.floor({ ...item, name, dir: 0, map: undefined }, ["club"])).id;
      }
      if (id) lift(item, id);
      tick();
    });
    await this.step("Heights", heights.length);
    await Promise.all(heights.map((each) => each.then(() => tick())));
  }

  async states() {
    const wanted = this.record.floor.filter((item) => {
      const [id, state] = [this.here(item.id), number(item.state)];
      return id && this.isMine(item.id) && state !== null && !kindOf(item.name) && !STILL.test(item.name) && !STACKING.has(item.name) && room.floor.get(id).name === item.name && (number(room.floor.get(id).state) ?? 0) !== state;
    });
    const drawn = this.record.floor.filter(({ id, map }) => this.here(id) && this.isMine(id) && (map?.imageUrl || map?.r !== undefined));
    await this.step("States", wanted.length + drawn.length);
    await each(wanted, 6, async (item) => {
      if (!(await setState(this.here(item.id), number(item.state)))) problem(titleOf(item.name), "Its state could not be set", where(item));
      tick();
    });
    for (const { id, map } of drawn) {
      const now = this.here(id);
      if (map.imageUrl) {
        const values = new (oc.class("HabboMap"))();
        for (const [key, value] of Object.entries(map)) if (key !== "state") values.add(key, value);
        await send("other", "SetObjectData", now, values);
      } else if (["r", "g", "b"].some((key) => Number(room.floor.get(now).map?.[key]) !== Number(map[key]))) await setObject(now, "~146", (Number(map.r) << 16) | (Number(map.g) << 8) | Number(map.b));
      tick();
    }
  }

  async walls() {
    const wall = this.options.walls ? this.record.wall.filter(({ id }) => !this.ids.has(-id)) : [];
    await this.step("Wall items", wall.length);
    await each(wall, 4, async (item) => {
      const { id, why } = await this.placer.wall(item, this.from(item));
      if (id) {
        this.ids.set(-item.id, -id);
        if (item.note) await send("other", "SetItemData", id, item.note[0], this.text(item.note[1]));
        else if (number(item.state) !== null && !NOTE.test(item.name) && room.wall.get(id)?.state !== item.state) await setObject(-id, "-110", number(item.state));
      } else problem(titleOf(item.name, true), why, item.at);
      this.keep();
      tick();
    });
  }

  text(text) {
    return this.options.texts?.[text] || text;
  }
  // The box as it has to be here.
  mapped(box) {
    const items = (list) => list.map((id) => this.ids.get(id)).filter((id) => id !== undefined);
    const vars = box.vars.map((id) => this.names.of(id, box)).filter((id) => id !== null);
    const ints = [...box.ints];
    if (box.typeName) ints[3] = furni(box.typeName)?.id ?? ints[3];
    return { ...box, id: this.ids.get(box.id), ints, vars, items: items(box.items), items2: items(box.items2), text: SNAPSHOTS.has(box.name) ? "" : this.text(box.text) };
  }

  // Puts the furni of a snapshot as they were in it, for as long as saving takes.
  async posed(box) {
    const changed = [];
    for (const part of box.text.split(";").filter(Boolean)) {
      const [old, state, dir, x, y, altitude] = part.split(",");
      const [id, item] = [this.here(Number(old)), this.items.get(Number(old))];
      if (!id || !item) continue;
      const own = (value, usual, move = 0) => (value === undefined || value === "N" ? usual : Number(value) + move);
      const now = room.floor.get(id);
      const pose = { x: own(x, now.x, this.shift[0]), y: own(y, now.y, this.shift[1]), dir: own(dir, now.dir), z: altitude === undefined || altitude === "N" ? now.z : Number(altitude) / 100 + this.shift[2] };
      const before = { x: now.x, y: now.y, dir: now.dir, z: now.z, state: number(now.state) };
      const wanted = state === "N" ? null : number(state);
      const moves = ["x", "y", "dir", "z"].some((key) => Math.abs(pose[key] - before[key]) > 0.006);
      if (!moves && (wanted === null || wanted === before.state)) continue;
      changed.push([id, before, moves, wanted !== null && wanted !== before.state]);
      if (moves && !(await moveTo(id, pose))) problem(titleOf(item.name), "Could not be put as it is in a snapshot", where(item));
      if (wanted !== null && wanted !== before.state) await setState(id, wanted);
    }
    return async () => {
      for (const [id, before, moves, turned] of changed) {
        if (moves) await moveTo(id, before);
        if (turned && before.state !== null) await setState(id, before.state);
      }
    };
  }
  // A box of the same kind as it is in this room.
  usual({ id, name }) {
    if (!this.kinds.has(name)) this.kinds.set(name, readBox(this.ids.get(id)));
    const found = this.kinds.get(name);
    // One that did not answer says nothing about the others of its kind.
    found.then((box) => !box && this.kinds.get(name) === found && this.kinds.delete(name), () => {});
    return found;
  }
  // Gives whether the box was saved now. When others are saved at the same time a refusal can be of another box.
  async save(box, sure = true) {
    const { id } = box;
    if (this.here(id) === null || this.saved.has(id)) return false;
    const item = this.items.get(id);
    if (box.kind === "variable" && !box.text && !box.vars.length) {
      this.saved.add(id);
      return false;
    }
    const usual = await this.usual(box);
    const wanted = this.mapped(box);
    const undo = SNAPSHOTS.has(box.name) && box.text ? await this.posed(box) : null;
    let why = usual ? await saveBox(wanted, usual) : "No answer";
    if (why && NAMED.has(box.name)) why = await this.apart(wanted, usual, item);
    await undo?.();
    if (why && sure) problem(titleOf(box.name), why.split(".").slice(-2).join(" ").replaceAll("_", " "), where(item));
    if (!why) this.saved.add(id);
    this.keep();
    return !why;
  }
  // Out of its stack, one at a time, for a name that is not free there yet.
  apart(box, usual, item) {
    const mine = async () => {
      if (!(await moveTo(box.id, { x: this.spot[0], y: this.spot[1], dir: item.dir, z: this.level ?? 0 }))) return "Could not be put apart";
      const why = await saveBox(box, usual);
      await moveTo(box.id, item);
      return why;
    };
    return (this.last = (this.last ?? Promise.resolve()).then(mine));
  }

  async variables() {
    const wired = this.record.wired;
    const abroad = await between(this.source);
    this.names = new Names({ ids: this.ids, abroad, same: !this.source.hotel || this.source.hotel === hotel(), keep: this.source.room === room.id && this.source.hotel === hotel() });
    let waiting = this.boxes.filter(({ kind }) => kind === "variable");
    await this.step("Variables", waiting.length);
    if (!waiting.length && !this.boxes.length) return;
    for (const box of waiting) box.variable ??= wired.names[box.text];
    while (waiting.length) {
      const now = waiting.filter((box) => this.names.ready(box));
      for (const box of now.length ? now : waiting) {
        await gate();
        await this.save(box);
        const made = this.here(box.id) ? await readBox(this.ids.get(box.id)) : null;
        if (made?.variable) this.names.learn(box.variable, made.variable);
        tick();
      }
      waiting = now.length ? waiting.filter((box) => !now.includes(box)) : [];
    }
    const here = new Map([...(await variablesHere()).values()].map(({ id, name }) => [name, id]));
    for (const [name, old] of Object.entries(wired.names ?? {})) if (!this.names.one(old)) this.names.learn(old, here.get(name));
    for (const [name, value] of Object.entries(this.options.back ? {} : (wired.roomValues ?? {}))) {
      const id = here.get(name);
      if (id) await send("set", "WiredSetObjectVariableValue", ROOM, 0, id, this.ids.get(value) ?? value, 0);
    }
    for (const [old, holders] of Object.entries(wired.furniValues ?? {})) {
      // What is outside of a section keeps the value it has now.
      const wanted = pairsOf(holders).filter(([item]) => this.items.has(item) && this.here(item) && this.isMine(item));
      const id = this.names.one(old) ?? here.get(old);
      if (!wanted.length) continue;
      if (!id) {
        problem("Variables", `${wanted.length} furni did not get a value, because their variable is not here`);
        continue;
      }
      await each(wanted, 4, async ([item, value]) => {
        const now = this.ids.get(item);
        // One that has the variable already, from its wired, only gets the value.
        if (!(await setObject(now, id, value, MAKE)) && !(await setObject(now, id, value))) problem(titleOf(this.items.get(item).name), "The value of its variable was not taken", where(this.items.get(item)));
      });
    }
  }
  // The windows and links the wired uses. A trigger on a button is only taken when its window has that button.
  async screens() {
    const { screens = [], wiredLinks = [] } = this.record;
    const contracts = this.record.floor.filter(({ id, name }) => CONTRACT.test(name) && this.here(id) && this.isMine(id));
    await this.step("Wired windows", this.options.wired ? screens.length + wiredLinks.length : 0);
    if (!this.options.wired) return;
    const set = async (id, task) => {
      const now = this.isMine(id) ? this.here(id) : null;
      if (now) {
        const why = await task(now).catch((error) => {
          if (error instanceof Stopped) throw error;
          return "No answer";
        });
        if (why) problem(titleOf(this.items.get(id).name), why, where(this.items.get(id)));
      }
      tick();
    };
    for (const { id, ...wanted } of screens) await set(id, async (now) => {
      const { values } = await ask("other", "WiredUiGetConfiguration", [now], "WiredUiConfiguration", { where: (message) => message.values.data?.furniId === now });
      const screen = Object.assign(values.data.clone(), wanted, { furniId: now, title: this.text(wanted.title), body: this.text(wanted.body), options: wanted.options ?? [] });
      const answer = await ask("other", "WiredUiSaveConfiguration", [{ getMessageArray: () => Object.getPrototypeOf(values.data).getMessageArray.call(screen) }], "WiredUiSaveConfigurationResult", { where: (message) => message.values.furniId === now });
      return answer.values.errorCode ? `Its window was refused (${answer.values.errorCode})` : "";
    });
    for (const { id, network, name, receiveLocal } of wiredLinks) await set(id, async (now) => {
      const { values } = await ask("other", "WiredLinkGetConfiguration", [now], "WiredLinkConfiguration", { where: (message) => message.values.furniId === now });
      const networks = [...values.networks];
      const found = network === "0" ? { id: "0" } : (networks.find((each) => each.id === network) ?? networks.find((each) => each.name === name));
      if (!found) return `You have no link network ${name || network}`;
      const answer = await ask("other", "WiredLinkSaveConfiguration", [now, found.id, receiveLocal], "WiredLinkOperationResult", { where: (message) => message.values.furniId === now });
      return answer.values.resultCode ? `Its link was refused (${answer.values.resultCode})` : "";
    });
    for (const item of contracts) problem(titleOf(item.name), "What is in a contract is not copied, fill it in yourself", where(item));
  }
  async wired() {
    const known = new Set((this.record.wired?.boxes ?? []).map(({ id }) => id));
    const bare = this.options.wired ? this.record.floor.filter(({ id, name }) => kindOf(name) && !known.has(id)).length : 0;
    if (bare) problem("Wired", `${bare} ${bare === 1 ? "box has" : "boxes have"} no settings in this copy. Copy it again where you have rights`);
    const boxes = this.boxes.filter(({ id, kind }) => kind !== "variable" && this.here(id) !== null);
    await this.step("Wired", boxes.length);
    const now = new Map();
    const read = async (box) => now.set(box.id, await readBox(this.ids.get(box.id)));
    const right = (box) => now.get(box.id) && sameBox(now.get(box.id), this.mapped(box));
    if (this.options.moves) await each(boxes, 6, read);
    const kept = boxes.filter((box) => right(box) && now.get(box.id).text === box.text);
    for (const { id } of kept) this.saved.add(id);
    tick(kept.length);
    let left = boxes.filter((box) => !kept.includes(box));
    for (let at = 0; at < 3 && left.length; at++) {
      const reads = [];
      const save = async (box) => {
        if (at) this.saved.delete(box.id);
        if (await this.save(box, at > 0)) reads.push(read(box));
        if (!at) tick();
      };
      const [snapshots, others] = [left.filter(({ name }) => SNAPSHOTS.has(name)), left.filter(({ name }) => !SNAPSHOTS.has(name))];
      // Others name what an add-on makes, such as an item of a context menu.
      await each(others.filter(({ kind }) => kind === "addon"), at ? 1 : 4, save);
      await each(others.filter(({ kind }) => kind !== "addon"), at ? 1 : 4, save);
      await each(snapshots, 1, save);
      await Promise.all(reads);
      left = left.filter((box) => (this.saved.has(box.id) ? now.has(box.id) && !right(box) : !at));
    }
    for (const { id, name } of left) problem(titleOf(name), "Is not saved as it is in the copy", where(this.items.get(id)));
    if (this.names?.lost.size) problem("Wired", `${this.names.lost.size} variables of other rooms are not here`);
  }

  // Makes the special values of a furni the same as in the copy: the ones it should not have go first.
  async same(old, wanted) {
    const id = this.here(Number(old));
    if (!id) return true;
    for (let at = 0; at < 4; at++) {
      const now = Object.fromEntries(Object.entries((await readObject(id)) ?? {}).filter(([key]) => key.startsWith("~")));
      const extra = Object.keys(now).filter((key) => !(key in wanted));
      const wrong = Object.keys(wanted).filter((key) => now[key] !== wanted[key]);
      if (!extra.length && !wrong.length) return true;
      for (const key of extra) await setObject(id, key, 0, TAKE);
      for (const key of wrong) await setObject(id, key, wanted[key], key in now ? 0 : MAKE);
    }
    return false;
  }
  async settings() {
    const { hides = {}, colors = {}, labels = [] } = this.record;
    const special = [...Object.entries(hides), ...Object.entries(colors)].filter(([id]) => this.isMine(id));
    await this.step("Settings", special.length + labels.length);
    for (const [id, wanted] of special) {
      if (!(await this.same(id, wanted))) problem(titleOf(this.items.get(Number(id))?.name), "Not all of its settings were taken", where(this.items.get(Number(id))));
      tick();
    }
    for (const { id, text, color, seen, open, region } of labels) {
      const now = this.isMine(id) ? this.here(id) : null;
      if (now && region) await send("label", "SetFurnitureRegionData", { ...region, furnitureId: now, areas: region.areas.map(([x, y, width, height]) => ({ x: x + (this.record.part ? this.shift[0] : 0), y: y + (this.record.part ? this.shift[1] : 0), width, height })) });
      else if (now) {
        const [is, wanted] = [room.labels.get(now), this.text(text)];
        if (is?.text !== wanted) await send("label", "SetFurnitureLabelData", now, wanted);
        if (is?.color !== color || is?.seen !== seen || is?.open !== open) await send("label", "SetFurnitureLabelSettings", now, color, seen, open);
      }
      tick();
    }
    // Who may change and see the wired of the room, and its time zone.
    if (this.record.wiredRoom && !this.record.part && this.options.where === "new" && this.options.settings !== false && ext.game.room?.isOwner) await send("other", "WiredSetRoomSettings", ...this.record.wiredRoom);
  }
  async links() {
    const links = Object.entries(this.record.links ?? {}).filter(([id, target]) => target && this.isMine(id));
    const bots = this.options.bots ? (this.record.bots ?? []) : [];
    await this.step("Links and bots", links.length + bots.length);
    for (const [old, target] of links) {
      const [id, item] = [this.here(Number(old)), this.items.get(Number(old))];
      const wanted = this.ids.get(target) ?? this.options.linkers?.[target] ?? (this.source.hotel === hotel() ? target : null);
      if (id && wanted === null) problem(titleOf(item.name), "The room it goes to is not built yet", where(item));
      else if (id && !(await setObject(id, "~103", wanted, MAKE))) problem(titleOf(item.name), "Could not be linked", where(item));
      tick();
    }
    if (!bots.length) return;
    const answer = await ask("other", "GetBotInventory", [], "BotInventory").catch(() => null);
    const own = answer ? answer.values.items.getValues() : [];
    for (const bot of bots) {
      const at = own.findIndex(({ name }) => name === bot.name);
      if (at < 0) problem(bot.name, "You do not have this bot", where(bot));
      else await send("other", "PlaceBot", own.splice(at, 1)[0].id, bot.x, bot.y);
      tick();
    }
  }

  async check() {
    const floor = this.record.floor.filter(({ id, name }) => !STACKING.has(name) && this.ids.has(id) && this.isMine(id));
    await this.step("Check", floor.length);
    for (const item of floor) {
      const now = room.floor.get(this.ids.get(item.id));
      if (!now) problem(titleOf(item.name), "It is gone", where(item));
      else if (now.x !== item.x || now.y !== item.y || Math.abs(now.z - item.z) > 0.006 || (now.dir !== item.dir && now.name === item.name)) {
        if (!(await moveTo(now.id, item))) problem(titleOf(item.name), "Is not in its place", where(item));
      }
      tick();
    }
  }
  async tidy() {
    const own = this.record.floor.filter(({ id, name }) => STACKING.has(name) && this.here(id) === null);
    await this.step("Clean up", this.carpet.size + own.length);
    const left = await pickUp([...this.carpet].filter((id) => room.floor.has(id)), tick);
    this.carpet = left;
    await pickUp(this.placer.twice);
    for (const item of own) {
      const { id, why } = await this.placer.floor(item, this.sources);
      if (id) {
        this.link(item.id, id);
        await setHeight(id, item.z);
      } else problem(titleOf(item.name), why, where(item));
      tick();
    }
    await this.wiredOn();
  }

  async all() {
    await this.wiredOff();
    await this.lay();
    await this.place();
    await this.states();
    await this.walls();
    await this.variables();
    await this.screens();
    await this.wired();
    await this.settings();
    await this.links();
    await this.check();
    await this.tidy();
  }
}

const progressOf = (record, options) => ({ id: store.newId(), record: record.id, title: record.title, options, room: 0, ids: [], saved: [], carpet: [], at: Date.now() });

const empty = (avoid = new Set()) => {
  const full = new Set([...room.floor.values()].flatMap(tilesOf).map(([x, y]) => tileKey(x, y)));
  const { x, y } = ext.game.me ?? {};
  full.add(tileKey(x, y)).add(tileKey(room.door?.x, room.door?.y));
  const map = rows();
  for (let b = map.length - 1; b >= 0; b--) for (let a = map[b].length - 1; a >= 0; a--) if (heightAt(a, b, map) !== null && !full.has(tileKey(a, b)) && !avoid.has(tileKey(a, b))) return [a, b];
  throw new Error("There is no empty tile left to work on");
};
// Nothing can be put where you stand.
async function stepAside() {
  if (!room.door || !ext.game.me) return;
  ext.game.walk(room.door.x, room.door.y);
  for (let wait = 0; wait < 40 && (ext.game.me.x !== room.door.x || ext.game.me.y !== room.door.y); wait++) await sleep(250);
}

async function put(record, progress, options, step, { shift, spot, prepare }) {
  const builder = new Builder(record, { progress, options, step, spot, shift });
  try {
    await prepare?.(builder);
    await builder.all();
  } finally {
    builder.close();
  }
}
async function begin(progress, step) {
  await step("Room");
  await freshInventory().catch(() => problem("Inventory", "It did not come, so only Builders Club furni is used"));
  if (progress.room && room.id !== progress.room) await enter(progress.room);
  else await whole();
  progress.room = room.id;
  stay();
  if (!rights()) throw new Error("You can not build here");
}

async function work(record, progress, options, step) {
  await step("Room");
  if (options.where === "new" && !progress.room) {
    progress.room = await makeRoom(options.settings === false ? { ...record, settings: null } : record);
    await store.put("builds", progress);
  }
  await begin(progress, step);
  if (options.where !== "new" && !progress.ids.length && !progress.carpet.length && room.floor.size) throw new Error("There is furni in this room. A whole room is only built in an empty one");
  const door = record.door ?? room.door;
  const shape = isMember() && record.map;
  const { map, spots } = withSpots(record.map, 2);
  if (shape && !sameFloor(room.map, map)) await setFloor(map, { x: spots[0][0], y: spots[0][1], dir: 2 }, record.walls ?? {});
  if (!shape && !sameFloor(room.map, record.map)) throw new Error("The floor of this room is another one, and only Builders Club members can change it");
  await store.put("builds", progress);
  if (!shape) await stepAside();
  await put(record, progress, options, step, { spot: shape ? spots[1] : empty(new Set(record.floor.flatMap(tilesOf).map(([x, y]) => tileKey(x, y)))) });
  if (shape) await setFloor(record.map, door, record.walls ?? {});
  progress.done = true;
  await store.put("builds", progress);
  return progress;
}
const buildRoom = (record, options) =>
  run(`Building ${record.title}`, STEPS, (step) => {
    const progress = progressOf(record, options);
    // This room is the one you are in now, not the one you are in when the inventory has come.
    if (options.where !== "new") {
      progress.room = ext.game.room?.id ?? 0;
      if (room.complete && room.id === progress.room) stay();
    }
    return work(record, progress, options, step);
  });

Object.assign(ext.parts, { freshInventory, STEPS, Builder, progressOf, withSpots, setFloor, saveSettings, workRoom: work, begin, put, empty, stepAside, buildRoom, DISABLER });
