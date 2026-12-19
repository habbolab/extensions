const ext = oc.extension();
const PLANT = "16 ";
const GAP = 700;
const state = ext.state({ busy: "", treating: false });

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const fit = (field, text) => {
  field.caption = text;
  for (let end = text.length; end > 1 && field.textWidth > field.width - 4; ) field.caption = `${text.slice(0, --end).trimEnd()}...`;
};
const plants = () => (ext.game.room?.users ?? []).filter((user) => user.kind === "pet" && String(user.figure ?? "").startsWith(PLANT));

const treat = async () => {
  const list = plants();
  const room = ext.game.room?.id;
  if (!list.length) return "No monster plants in this room.";
  let treated = 0;
  for (const [at, plant] of list.entries()) {
    if (ext.game.room?.id !== room) return `Stopped: you left the room after ${plural(treated, "plant")}.`;
    if (!plants().some((other) => other.id === plant.id)) continue;
    state.busy = `Treating ${at + 1} of ${list.length}: ${plant.name}`;
    ext.packets.send("RespectPet", plant.id);
    treated++;
    await new Promise((done) => ext.setTimeout(done, GAP));
  }
  return `Treated ${plural(treated, "plant")}.`;
};
const treatAll = async () => {
  if (state.treating) return;
  state.treating = true;
  try {
    state.busy = await treat();
  } catch (error) {
    state.busy = "";
    throw error;
  } finally {
    state.treating = false;
  }
};

const win = ext.ui.layout("layouts/plant_care.xml", { command: ":plants", menu: true, center: true });
const show = win.open.bind(win);
let template = null;
let listed = "";
const refresh = () => {
  const rows = win.find("plants");
  if (!rows) return;
  template ??= rows.removeListItem(rows.getListItemByName("plant_row"));
  const list = plants();
  const key = JSON.stringify(list.map((plant) => [plant.id, plant.name, plant.x, plant.y]));
  if (key !== listed) {
    listed = key;
    rows.destroyListItems();
    for (const [at, plant] of list.entries()) {
      const row = template.clone();
      row.color = at % 2 ? 0xfff4f4f1 : 0xffffffff;
      fit(row.findChildByName("plant_name"), String(plant.name ?? ""));
      row.findChildByName("plant_where").caption = `${plant.x}, ${plant.y}`;
      rows.addListItem(row);
    }
  }
  win.show("empty", !list.length)
    .text("count", list.length ? `${plural(list.length, "monster plant")} here` : "No monster plants here")
    .text("status", state.busy)
    .enable("treat", list.length > 0 && !state.treating);
};
win.open = () => (show(), refresh(), win);
win.click("treat", treatAll);
ext.own(state.watch(refresh));
ext.game.watch(refresh);
ext.own(() => template?.dispose());
