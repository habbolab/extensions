const ext = oc.extension();
const { kindOf } = ext.parts;

const NAME = "openclient-room-tools";
const STORES = ["records", "builds", "variables", "projects", "texts"];
let opening = null;
const base = () =>
  (opening ??= new Promise((done, failed) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => STORES.forEach((name) => request.result.createObjectStore(name, { keyPath: "id" }));
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  }));
async function use(name, mode, work) {
  const database = await base();
  return new Promise((done, failed) => {
    const request = work(database.transaction(name, mode).objectStore(name));
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  });
}
const all = (name) => use(name, "readonly", (store) => store.getAll());
const get = (name, id) => use(name, "readonly", (store) => store.get(id));
const put = (name, value) => use(name, "readwrite", (store) => store.put(value));
const drop = (name, id) => use(name, "readwrite", (store) => store.delete(id));
ext.own(() => opening?.then((database) => database.close()));

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const boxesOf = (record) => record.wired?.boxes ?? [];
// What the lists show, so they do not have to hold every furni of every room.
const summaryOf = (record) => ({
  id: record.id,
  part: record.part,
  backup: Boolean(record.backup),
  title: record.title,
  hotel: record.hotel,
  room: record.room,
  owner: record.owner,
  at: record.at,
  size: record.size,
  floor: record.floor.length,
  wall: record.wall.length,
  wired: boxesOf(record).length,
  boxes: record.floor.filter(({ name }) => kindOf(name)).length,
  variables: boxesOf(record).filter(({ kind }) => kind === "variable").length,
  links: Object.keys(record.links ?? {}).length,
  bots: record.bots?.length ?? 0,
  outside: record.outside?.length ?? 0,
  missed: record.missed ?? 0,
  picture: record.picture,
});

// Files of an older room tool.
const OLD_KINDS = { triggers: "trigger", conditions: "condition", effects: "effect", addons: "addon", selectors: "selector", variables: "variable" };
const oldBox = (kind) => (box) => ({
  id: box.wiredId,
  kind,
  name: box.classname ?? "",
  ints: box.options ?? [],
  text: box.config ?? "",
  items: box.items ?? [],
  items2: box.secondItems ?? [],
  vars: (box.variableIds ?? []).map(String),
  furniFrom: box.furniSources ?? [],
  usersFrom: box.userSources ?? [],
  most: box.selectionLimit,
  ...(kind === "effect" && { delay: box.delay ?? 0 }),
  ...(kind === "condition" && { quantifier: box.quantifier ?? 0 }),
  ...(kind === "selector" && { filter: Boolean(box.filter), invert: Boolean(box.inverse) }),
  ...(kind === "variable" && box.variableId && { variable: String(box.variableId), value: box.variableValue }),
});
// They keep what a snapshot holds apart from the box.
const withSnapshots = (boxes, bindings = []) => {
  const of = Map.groupBy ? Map.groupBy(bindings, ({ wiredId }) => wiredId) : bindings.reduce((map, each) => map.set(each.wiredId, [...(map.get(each.wiredId) ?? []), each]), new Map());
  return boxes.map((box) => {
    const held = of.get(box.id);
    if (!held || box.text) return box;
    return { ...box, text: held.map(({ furniId, state, rotation, location, altitude }) => [furniId, state ?? "N", rotation ?? "N", location?.x ?? "N", location?.y ?? "N", altitude ?? "N"].join(",")).join(";") };
  });
};
const oldWired = (wired) =>
  wired && {
    boxes: withSnapshots(Object.entries(OLD_KINDS).flatMap(([group, kind]) => (wired[group] ?? []).map(oldBox(kind))), wired.bindings),
    names: Object.fromEntries(Object.entries(wired.variables_map ?? {}).map(([name, id]) => [name, String(id)])),
    roomValues: wired.room_variable_values ?? {},
    furniValues: wired.furni_variable_values ?? {},
  };
function fromRoomTools(file, title) {
  const part = Boolean(file.section || file.bounds);
  const { bounds } = file;
  const floor = file.floor_layout.map((item) => ({ id: item.id, name: item.classname ?? `type_${item.type_id}`, x: item.x, y: item.y, z: item.z, dir: item.rotation ?? 0, state: String(item.state ?? "") }));
  const links = Object.fromEntries(Object.entries(file.room_links ?? {}).filter(([, target]) => target));
  const [x, y] = [bounds?.min_x ?? bounds?.x ?? file.origin_x ?? 0, bounds?.min_y ?? bounds?.y ?? file.origin_y ?? 0];
  const far = floor.reduce(([right, down], item) => [Math.max(right, item.x), Math.max(down, item.y)], [x, y]);
  return {
    part,
    title,
    hotel: file.hotel ?? "",
    room: file.room_id ?? 0,
    map: file.floor_map?.replace(/\r$/, "") ?? "",
    door: file.entry_x == null ? null : { x: file.entry_x, y: file.entry_y, dir: file.entry_dir ?? 2 },
    model: file.model,
    look: { floor: file.floor, wall: file.wallpaper, landscape: file.landscape },
    floor,
    wall: (file.wall_layout ?? []).map((item) => ({ id: Number(item.id), name: item.classname ?? `type_${item.type_id}`, at: item.location.split(" a=")[0], state: String(item.state ?? ""), ...(item.postit && { note: [item.postit.color, item.postit.text] }) })),
    bots: (file.bots ?? []).map(({ name, x, y, dir = 2 }) => ({ name, x, y, dir })),
    wired: oldWired(file.wired),
    hides: file.wired?.area_hide ?? {},
    links,
    ...(part && { area: { x, y, w: far[0] - x + 1, h: far[1] - y + 1 } }),
  };
}

// Files with a preset: furni with their wired.
const presetBoxes = (wired) => oldWired({ ...wired, bindings: [] });
function fromPresets(file, title) {
  const furni = file.furni ?? file.furniture;
  const wired = file.wired ?? file.wireds;
  const floor = furni.map((item) => ({ id: item.id, name: item.className, x: item.location.x, y: item.location.y, z: item.location.z, dir: item.rotation, state: item.state ?? "" }));
  for (const { furniId, red, green, blue } of file.recolorables ?? []) Object.assign(floor.find(({ id }) => id === furniId) ?? {}, { map: { r: red, g: green, b: blue } });
  for (const { furniId, ...values } of file.adsBackgrounds ?? []) Object.assign(floor.find(({ id }) => id === furniId) ?? {}, { map: values });
  const made = presetBoxes(wired ?? {});
  const nameOf = new Map(floor.map(({ id, name }) => [id, name]));
  made.boxes = withSnapshots(made.boxes.map((box) => ({ ...box, name: nameOf.get(box.id) ?? "" })), file.bindings);
  const right = Math.max(0, ...floor.map(({ x }) => x));
  const down = Math.max(0, ...floor.map(({ y }) => y));
  return {
    part: true,
    title,
    hotel: "",
    room: 0,
    map: "",
    door: null,
    look: {},
    floor,
    wall: [],
    bots: [],
    wired: made,
    hides: {},
    links: {},
    labels: (file.labels ?? []).map(({ furniId, text, color, access, alwaysOpen }) => ({ id: furniId, text, color, seen: access, open: alwaysOpen })),
    area: { x: 0, y: 0, w: right + 1, h: down + 1 },
  };
}

// Files that go with rooms: texts in other languages, names of variables, and rooms that belong together.
const LANGUAGES = /^(com|com\.br|com\.tr|de|es|fi|fr|it|nl)$/;
// Some of those files have their letters written twice.
const repaired = (text) => {
  if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(text) || /[^\u0000-\u00ff]/.test(text)) return text;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(text, (letter) => letter.charCodeAt(0)));
  } catch {
    return text;
  }
};
async function readOther(file, title) {
  if (file?.texts && !Array.isArray(file.texts)) {
    const known = (await get("texts", "all"))?.texts ?? {};
    const from = file.source_hotel;
    for (const [text, entry] of Object.entries(file.texts)) {
      const words = Object.fromEntries(Object.entries(entry).filter(([key, value]) => LANGUAGES.test(key) && typeof value === "string").map(([key, value]) => [key, repaired(value)]));
      if (from) words[from] ??= repaired(text);
      known[repaired(text)] = { ...known[repaired(text)], ...words };
    }
    await put("texts", { id: "all", texts: known });
    return `${Object.keys(file.texts).length} texts`;
  }
  if (file?.variables && file.hotel && !Array.isArray(file.variables)) {
    const known = (await get("variables", file.hotel))?.names ?? {};
    await put("variables", { id: file.hotel, names: { ...known, ...file.variables }, at: Date.now() });
    return `${Object.keys(file.variables).length} variables of ${file.hotel}`;
  }
  if (Array.isArray(file?.rooms) && file.name) {
    const records = await all("records");
    const rooms = file.rooms.map((name) => records.filter((record) => record.title === name).sort((a, b) => b.at - a.at)[0]?.id).filter(Boolean);
    if (!rooms.length) throw new Error(`Open the rooms of ${title} first`);
    await put("projects", { id: newId(), title: file.name, rooms, at: Date.now() });
    return `Project ${file.name}`;
  }
  return "";
}
const textsFor = async (hotel) => Object.fromEntries(Object.entries((await get("texts", "all"))?.texts ?? {}).filter(([, words]) => words[hotel]).map(([text, words]) => [text, words[hotel]]));

function read(file, title) {
  if (file?.format === "room-tools") return file.records.map((record) => ({ ...record, id: newId() }));
  const made = file?.floor_layout ? fromRoomTools(file, title) : (file?.furni ?? file?.furniture) ? fromPresets(file, title) : null;
  if (!made) throw new Error(`${title} is not a room, a section or a preset`);
  return [{ ...made, id: newId(), at: Date.now(), size: made.area ? [made.area.w, made.area.h] : null }];
}
const write = (records) => JSON.stringify({ format: "room-tools", version: 1, records: records.map(({ picture, ...record }) => record) });

Object.assign(ext.parts, { store: { all, get, put, drop, newId }, summaryOf, readFile: read, readOther, textsFor, repaired, writeFile: write });
