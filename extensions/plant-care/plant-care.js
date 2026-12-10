const ext = oc.extension();
const PLANT = "16 ";
const GAP = 700;
const state = ext.state({ busy: "" });

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const plants = () => (ext.game.room?.users ?? []).filter((user) => user.kind === "pet" && String(user.figure ?? "").startsWith(PLANT));

const treatAll = async () => {
  const list = plants();
  const room = ext.game.room?.id;
  if (!list.length) return (state.busy = "No monster plants in this room.");
  for (const [at, plant] of list.entries()) {
    if (ext.game.room?.id !== room) return (state.busy = "Stopped: you left the room.");
    if (!plants().some((other) => other.id === plant.id)) continue;
    state.busy = `Treating ${at + 1} of ${list.length}: ${plant.name}`;
    ext.packets.send("RespectPet", plant.id);
    await new Promise((done) => ext.setTimeout(done, GAP));
  }
  state.busy = `Treated ${plural(list.length, "plant")}.`;
};

const view = ext.ui.window({ title: "Plant care", width: 380, watch: state, refresh: 2000 }, (ui) => [
  ui.table({
    height: 180,
    columns: [["name", "Plant", 0.6], ["where", "Where", 0.4]],
    rows: plants,
    key: (plant) => `${plant.id}:${plant.x}:${plant.y}`,
    format: (plant, column) => (column === "name" ? plant.name : `${plant.x}, ${plant.y}`),
  }),
  ui.row(
    ui.text(() => state.busy || (plants().length ? `${plural(plants().length, "monster plant")} here` : "No monster plants here")),
    ui.button("Treat all", treatAll, { green: true, width: 110, disabled: () => state.busy.startsWith("Treating") }),
  ),
]);

ext.ui.command(":plants", () => view.open());
ext.ui.menu("Plant care", () => view.open());
