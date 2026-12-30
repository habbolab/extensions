const ext = oc.extension();
const { run, tick, problem, room, roomName, whole, rights, hotel, ask, readBoxes, readObject, kindOf, titleOf, readVariables, readHolders, rememberVariables, store, each, SNAPSHOTS, tilesOf, heightAt, NOTE } = ext.parts;

const READ = /^(conf_area_hide|wf_room_linker|roombg_color)$/;
const SCREEN = /^wf_ui_/;
const LINK = "wf_link";
const SHARED = 11;

const where = ({ x, y }) => `${x}, ${y}`;

async function readScreen(id) {
  const { values } = await ask("other", "WiredUiGetConfiguration", [id], "WiredUiConfiguration", { where: (message) => message.values.data?.furniId === id });
  const { furniId, inputPrefix, ...screen } = ext.packets.plain(values.data);
  return screen;
}
async function readLink(id) {
  const { values } = await ask("other", "WiredLinkGetConfiguration", [id], "WiredLinkConfiguration", { where: (message) => message.values.furniId === id });
  const network = String(values.selectedNetworkId ?? "0");
  return { network, name: [...(values.networks ?? [])].find((each) => each.id === network)?.name ?? "", receiveLocal: Boolean(values.receiveLocal) };
}
// Without the variables the other settings of the wired are still of use.
const variablesHere = () =>
  readVariables().catch((error) => {
    if (error instanceof ext.parts.Stopped) throw error;
    problem("Variables", error.message);
    return new Map();
  });
async function readNote(id) {
  const { values } = await ask("other", "GetItemData", [id], "ItemDataUpdate", { where: (message) => Number(message.values.id) === id });
  const [, color, text = ""] = /^([0-9A-Fa-f]{6})\s?([\s\S]*)$/.exec(values.itemData ?? "") ?? [];
  return [color ?? "FFFF33", text];
}

async function readWired(items) {
  const boxes = await readBoxes(items.map(({ id }) => id), { seen: () => tick(), missed: (id) => problem(titleOf(room.floor.get(id)?.name), "Its settings did not come", id) });
  const variables = boxes.length ? await variablesHere() : new Map();
  const names = {};
  const shared = {};
  for (const { id, name } of variables.values()) if (!/^[-~s]/.test(id)) names[name] = id;
  const roomValues = {};
  const furniValues = {};
  for (const box of boxes) {
    if (box.kind !== "variable") continue;
    box.variable ??= names[box.text];
    if (box.name === "wf_var_room" && box.value !== undefined) roomValues[box.text] = box.value;
    if (box.name === "wf_var_furni" && box.variable) {
      const holders = await readHolders(box.variable);
      if (holders) furniValues[box.variable] = holders;
      else problem(box.text, "The values furni have of it did not come");
    }
    if (box.ints[0] === SHARED || box.name === "wf_var_reference") shared[box.text] = box.name === "wf_var_reference" ? box.vars[0] : box.variable;
  }
  if (Object.keys(shared).length) await rememberVariables(shared);
  // A selector on @class_id holds the number a furni has on this hotel only.
  for (const box of boxes) if (box.name === "wf_slc_furni_with_var" && box.vars.includes("-101")) box.typeName = ext.parts.nameOf(box.ints[3]);
  return { boxes: boxes.map(({ usual, ...box }) => box), names, roomValues, furniValues };
}

async function readSettings() {
  if (!ext.game.room?.isOwner) return null;
  const answer = await ask("other", "GetRoomSettings", [room.id], "RoomSettingsData", { tries: 2 }).catch(() => null);
  if (!answer) return null;
  const { bannedUsersById, bannedUsersList, controllerList, controllersById, highlightedUserId, hiddenByBc, roomId, ...settings } = ext.packets.plain(answer.values.data);
  return settings;
}

const PICTURE = [130, 106];
const INKS = ["#d9822b", "#5aa3c4", "#5cb56a", "#c9c0b0", "#b0588f", "#e0c34a", "#8d7ac2", "#c96a5a"];
const shade = (hex, by) => `#${[1, 3, 5].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * by).toString(16).padStart(2, "0")).join("")}`;
const inkOf = ({ name, map }) => (map?.r !== undefined ? `#${[map.r, map.g, map.b].map((value) => Number(value).toString(16).padStart(2, "0")).join("")}` : kindOf(name) ? "#e6dfca" : INKS[[...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % INKS.length]);
// A small drawing of the room, from its floor and its furni.
function drawing({ map, floor, area }) {
  const [width, height] = PICTURE;
  const paper = Object.assign(document.createElement("canvas"), { width, height });
  const pen = paper.getContext("2d");
  const ground = new Set();
  // Only the part of the floor with something on it, or it gets too small to see.
  const [xs, ys] = [floor.map(({ x }) => x), floor.map(({ y }) => y)];
  const near = ([x, y]) => !floor.length || (x >= Math.min(...xs) - 1 && x <= Math.max(...xs) + 1 && y >= Math.min(...ys) - 1 && y <= Math.max(...ys) + 1);
  if (map) map.split("\r").forEach((row, y) => [...row].forEach((tile, x) => tile !== "x" && near([x, y]) && ground.add(`${x} ${y}`)));
  if (area) for (let y = area.y; y < area.y + area.h; y++) for (let x = area.x; x < area.x + area.w; x++) ground.add(`${x} ${y}`);
  const spots = (area ? [...ground].filter((key) => ((x, y) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h)(...key.split(" ").map(Number))) : [...ground]).map((key) => key.split(" ").map(Number));
  if (!spots.length) return "";
  const range = (pick) => [Math.min(...spots.map(pick)), Math.max(...spots.map(pick))];
  const [left, right] = range(([x, y]) => x - y);
  const [top, bottom] = range(([x, y]) => x + y);
  const scale = Math.min((width - 8) / (right - left + 2), (height - 22) / ((bottom - top + 2) / 2), 14) / 2;
  const at = (x, y, z = 0) => [width / 2 + (x - y - (left + right) / 2) * scale, (height + 10) / 2 + (x + y - (top + bottom) / 2 - 1) * (scale / 2) - z];
  const face = (points, ink) => {
    pen.fillStyle = ink;
    pen.beginPath();
    points.forEach((point, index) => (index ? pen.lineTo(...point) : pen.moveTo(...point)));
    pen.fill();
  };
  const top4 = (x, y, z) => [at(x, y, z), at(x + 1, y, z), at(x + 1, y + 1, z), at(x, y + 1, z)];
  for (const [x, y] of spots) face(top4(x, y, 0), (x + y) % 2 ? "#d3cdbd" : "#dcd7c9");
  const tall = new Map();
  for (const item of [...floor].sort((a, b) => a.z - b.z)) for (const [x, y] of tilesOf(item)) if (ground.has(`${x} ${y}`)) tall.set(`${x} ${y}`, [x, y, item, item.z]);
  for (const [x, y, item, z] of [...tall.values()].sort((a, b) => a[0] + a[1] - b[0] - b[1])) {
    const ink = inkOf(item);
    const up = Math.min(scale * 2.2, scale * (0.35 + Math.max(0, z) * 0.35));
    face([at(x, y + 1), at(x + 1, y + 1), at(x + 1, y + 1, up), at(x, y + 1, up)], shade(ink, 0.76));
    face([at(x + 1, y + 1), at(x + 1, y), at(x + 1, y, up), at(x + 1, y + 1, up)], shade(ink, 0.6));
    face(top4(x, y, up), ink);
  }
  return paper.toDataURL("image/png");
}

const STEPS = ["Furni", "Special furni", "Wired", "Saving"];
async function capture(step, { floor, wall, bots, area }) {
  const record = {
    id: store.newId(),
    part: Boolean(area),
    hotel: hotel(),
    room: room.id,
    model: area ? "" : room.model,
    owner: "",
    at: Date.now(),
    map: area ? "" : room.map,
    door: area ? null : room.door,
    look: area ? {} : { ...room.look },
    walls: area ? null : { ...room.walls, tall: room.wallHeight },
    floor: floor.map(({ id, name, x, y, z, dir, state, map, extra }) => ({ id, name, x, y, z, dir, state, ...(map && { map }), ...(extra > 1 && { extra }) })),
    wall: wall.map(({ id, name, at, state }) => ({ id, name, at, state })),
    bots,
    hides: {},
    links: {},
    colors: {},
    labels: floor.map(({ id }) => room.labels.get(id)).filter(Boolean),
    screens: [],
    wiredLinks: [],
    area,
    size: area ? [area.w, area.h] : null,
    base: area ? (heightAt(area.x, area.y) ?? 0) : 0,
  };
  const special = floor.filter(({ name }) => READ.test(name) || SCREEN.test(name) || name === LINK);
  const notes = record.wall.filter(({ name }) => NOTE.test(name));
  await step("Special furni", special.length + notes.length);
  await each(special, 3, async ({ id, name, ...spot }) => {
    try {
      if (SCREEN.test(name)) record.screens.push({ id, ...(await readScreen(id)) });
      else if (name === LINK) record.wiredLinks.push({ id, ...(await readLink(id)) });
      else {
        const values = await readObject(id);
        if (!values) throw new Error("No answer");
        if (name === "wf_room_linker") record.links[id] = Number(values["~103"] ?? 0);
        else (name === "conf_area_hide" ? record.hides : record.colors)[id] = Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith("~")));
      }
    } catch (error) {
      if (error instanceof ext.parts.Stopped) throw error;
      problem(titleOf(name), "Its settings did not come", where(spot));
    }
    tick();
  });
  for (const note of notes) {
    note.note = await readNote(note.id).catch(() => undefined);
    tick();
  }
  const wired = floor.filter(({ name }) => kindOf(name));
  await step("Wired", wired.length);
  if (wired.length && rights()) record.wired = await readWired(wired);
  else if (wired.length) problem("Wired", "You have no rights here, so only the boxes are copied");
  if (wired.length && ext.game.room?.isOwner) {
    const answer = await ask("other", "WiredGetRoomSettings", [], "WiredRoomSettings", { tries: 1 }).catch(() => null);
    if (answer) record.wiredRoom = [answer.values.modifyPermissionMask, answer.values.readPermissionMask, answer.values.timezone];
  }
  return record;
}
async function finish(step, record, title) {
  await step("Saving");
  record.title = title;
  record.missed = ext.parts.work.problems.length;
  record.picture = drawing(record);
  await store.put("records", record);
  return record;
}

const BACKUPS = 3;
// All of the room as it is now, before something is changed in it.
async function backUp(step) {
  const record = await capture((name, total) => step("Backup", total), { floor: [...room.floor.values()], wall: [...room.wall.values()], bots: botsOf(), area: null });
  Object.assign(record, { title: roomName(), backup: true, picture: drawing(record) });
  await store.put("records", record);
  const old = (await store.all("records")).filter(({ backup, room: id }) => backup && id === room.id).sort((a, b) => b.at - a.at);
  for (const { id } of old.slice(BACKUPS)) await store.drop("records", id);
}

const botsOf = () => (ext.game.room?.users ?? []).filter(({ kind }) => kind === "bot").map(({ name, x, y, dir }) => ({ name, x, y, dir }));

const copyRoom = (title) =>
  run("Copying the room", STEPS, async (step) => {
    await whole();
    const record = await capture(step, { floor: [...room.floor.values()], wall: [...room.wall.values()], bots: botsOf(), area: null });
    record.settings = await readSettings();
    return finish(step, record, title || record.settings?.name || roomName());
  });

const usedBy = (boxes) => new Set(boxes.flatMap(({ name, items, items2, text }) => [...items, ...items2, ...(SNAPSHOTS.has(name) ? text.split(";").map((part) => Number(part.split(",")[0])) : [])]).filter(Boolean));
const copySection = (title, area) =>
  run("Copying the section", STEPS, async (step) => {
    await whole();
    const floor = [...room.floor.values()].filter(({ x, y }) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h);
    const record = await capture(step, { floor, wall: [], bots: [], area });
    const own = new Set(floor.map(({ id }) => id));
    record.outside = [...usedBy(record.wired?.boxes ?? [])].filter((id) => !own.has(id) && room.floor.has(id)).map((id) => room.floor.get(id)).map(({ id, name, x, y, z, dir, state }) => ({ id, name, x, y, z, dir, state }));
    return finish(step, record, title);
  });

Object.assign(ext.parts, { copyRoom, copySection, backUp, readWired, usedBy, variablesHere, drawing, SHARED, where });
