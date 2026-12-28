const ext = oc.extension();
const { clientWindows, commandsIn, extensionWindows, runCommand } = ext.parts;

const MY_ROOMS = 5;
const ROOMS_AGE = 60_000;
const CATALOG_FROM = 3;

// Told when something that was asked for has come.
const known = ext.state({ version: 0 });
const arrived = () => known.version++;

let installed = [];
let listed = [];
let store = null;
let rooms = [];
let roomsAsked = 0;
let waiting = 0;

ext.packets.intercept("in", "GuestRoomSearchResult", (message) => {
  const data = message.values.data;
  if (!waiting || data?.searchType !== MY_ROOMS) return;
  waiting = 0;
  message.block();
  rooms = [...data.rooms].map((room) => ({ id: room.flatId, name: room.roomName, users: room.userCount }));
  arrived();
});

async function readInstalled() {
  installed = await oc.extensions.list();
  arrived();
}
function readStore() {
  store ??= oc.extensions.store().then(
    (list) => (arrived(), list),
    () => ((store = null), []),
  );
  return store.then((list) => (listed = list));
}
function readRooms() {
  if (Date.now() - roomsAsked < ROOMS_AGE) return;
  if (!ext.packets.send("MyRoomsSearch")) return;
  roomsAsked = waiting = Date.now();
}
// What has to be asked for, each time the window opens.
function refresh() {
  ext.guard(readInstalled, "reading the extensions")();
  ext.guard(readStore, "reading the store")();
  readRooms();
}

const openclientWindows = () =>
  clientWindows().map((window) => ({ key: window.id, kind: "Open", name: window.name, detail: "openclient", run: window.open }));

const command = (word) => () => runCommand(word) || ext.ui.toast(`${word.split(" ")[0]} is not available`);

function ownWindows() {
  const items = [];
  for (const window of extensionWindows(installed)) {
    const [first, ...others] = window.commands;
    items.push({ key: window.id, kind: "Open", name: window.name, detail: first ?? "Extension", more: window.commands.join(" "), run: window.open });
    for (const word of others) items.push({ key: `command:${word}`, kind: "Command", name: word, detail: window.name, more: window.name, run: command(word) });
  }
  for (const item of installed)
    if (item.running && !item.opens && !item.builtIn)
      for (const word of commandsIn(item.description)) items.push({ key: `command:${word}`, kind: "Command", name: word, detail: item.name, more: item.name, run: command(word) });
  return items;
}

async function install(item) {
  const by = item.author ? ` by ${item.author}` : "";
  const uses = item.uses.length ? `\n\nUses: ${item.uses.join(", ")}` : "";
  if (!(await ext.ui.confirm(`Install ${item.name}${by}?\n\n${item.description}${uses}`, { yes: "Install" }))) return;
  try {
    await oc.extensions.install(item.source, { id: item.id, commit: item.commit, store: oc.extensions.storeAddress() });
    ext.ui.toast(`${item.name} installed`);
  } catch (error) {
    ext.ui.toast(`${item.name}: ${error.message}`);
  }
}
async function enable(item, on) {
  await oc.extensions.enable(item.id, on);
  ext.ui.toast(`${item.name} ${on ? "turned on" : "turned off"}`);
}
function manage() {
  const items = [];
  const have = new Set(installed.map((item) => item.id));
  for (const item of installed) {
    if (item.builtIn || item.id === ext.id) continue;
    const on = item.enabled !== false;
    items.push({ key: `toggle:${item.id}`, kind: "Extension", name: `Turn ${on ? "off" : "on"} ${item.name}`, detail: on ? "On" : "Off", run: () => enable(item, !on) });
  }
  for (const item of listed)
    if (!have.has(item.id) && !item.needs)
      items.push({ key: `install:${item.id}`, kind: "Extension", name: `Install ${item.name}`, detail: "Not installed", more: item.description, run: () => install(item) });
  return items;
}

const myRooms = () =>
  rooms.map((room) => ({ key: `room:${room.id}`, kind: "Room", name: room.name, detail: room.users === 1 ? "1 person" : `${room.users} people`, run: () => ext.game.goTo(room.id) }));

function people() {
  const room = ext.game.room;
  if (!room) return [];
  return room.users
    .filter((user) => user.kind === "user" && user.id !== ext.game.me?.id)
    .map((user) => ({ key: `person:${user.id}`, kind: "Person", name: user.name, detail: "Profile", run: () => ext.packets.send("GetExtendedProfile", user.id, true) }));
}

function inRoom() {
  const room = ext.game.room;
  if (!room) return [];
  const groups = new Map();
  for (const item of room.furni) {
    const name = item.name || item.className;
    const group = groups.get(name) ?? groups.set(name, { name, className: item.className, list: [] }).get(name);
    group.list.push(item);
  }
  return [...groups.values()].map(({ name, className, list }) => ({
    key: `furni:${className}`,
    kind: "In room",
    name,
    detail: `Walk, ${list.length} here`,
    more: className,
    run: () => ext.game.walk(list[0].x, list[0].y),
  }));
}

// Everything the hotel sells, read once; only searched from a few letters on.
let sold = null;
function catalog(query) {
  if (query.trim().length < CATALOG_FROM) return [];
  if (!sold) {
    const data = ext.game.engine.sessionDataManager.getFurniData({ furniDataReady: arrived });
    if (!data) return [];
    const names = new Map();
    for (const item of data) {
      if (!(item.purchaseOfferId > 0) || !item.localizedName || names.has(item.localizedName)) continue;
      names.set(item.localizedName, {
        key: `catalog:${item.fullName}`,
        kind: "Catalog",
        name: item.localizedName,
        detail: "Show in catalog",
        more: item.fullName,
        run: () => ext.game.engine.catalog.openCatalogPageByOfferId(item.purchaseOfferId, "NORMAL"),
      });
    }
    sold = [...names.values()];
  }
  return sold;
}

function itemsFor(query) {
  const typed = query.trim();
  const items = [...ownWindows(), ...openclientWindows(), ...myRooms(), ...people(), ...inRoom(), ...manage(), ...catalog(query)];
  // A command typed out, with what comes after it.
  if (/^[:;]\S+/.test(typed) && !items.some((item) => item.kind === "Command" && item.name === typed)) items.unshift({ key: "typed", kind: "Run", name: typed, detail: "Command", run: command(typed) });
  return items;
}

ext.parts = { ...ext.parts, known, refresh, itemsFor };
