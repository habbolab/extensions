const ext = oc.extension();
const { View, xml, INK, cut, room, roomName, watchRoom, whole, titleOf, store, readFile, cornerOf, askTile, cancelTile, asking, guide, skipped, start, stopGuide, skip } = ext.parts;
const { about, heading, table, action, menu, CARD } = xml;

const ROW = CARD + 8;
const LIST = ROW + 36;
const state = ext.state({ chosen: "", records: [] });

const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    if (error.message !== "Stopped") ext.ui.toast(error.message);
  }
}, "a button");

const chosen = () => state.records.find(({ id }) => id === state.chosen) ?? state.records[0] ?? null;
// Saved rooms and sections, the newest first, and files that were opened.
let opened = [];
async function load() {
  const saved = await store.all("records").catch(() => []);
  state.records = [...opened, ...saved.filter(({ backup }) => !backup).sort((a, b) => b.at - a.at)];
}
async function open(file) {
  const records = readFile(JSON.parse(await file.text()), file.name.replace(/\.json$/i, ""));
  opened = [...records, ...opened];
  await load();
  state.chosen = records[0].id;
}
function pickFile() {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json" });
  input.onchange = act(async () => input.files[0] && (await open(input.files[0])));
  input.click();
}

// A tile to put it on, or the tiles it was saved on.
async function begin(where) {
  const record = chosen();
  await whole();
  const { id } = room;
  const spot = where === "pick" ? await askTile(`Click the tile for its first corner`) : null;
  if (room.id !== id) throw new Error("You went to another room");
  start(record, spot);
}

asking.watch(() => {
  if (asking.text) ext.ui.toast(`${asking.text}. Escape stops.`);
  if (view.win?.element) view.win.element.visible = !asking.text;
});
ext.listen(window, "keydown", (event) => event.key === "Escape" && asking.text && cancelTile());
watchRoom((type) => type === "room" && view.render());

const stateOf = (step) => {
  const { done, wrong } = guide.status[step.key] ?? {};
  if (done) return "Done";
  if (wrong) return wrong;
  return step === guide.next ? "Next" : skipped.has(step.key) ? "Skipped" : "";
};

function card() {
  const record = chosen();
  const running = guide.steps.length > 0;
  const done = guide.status.filter((each) => each.done).length;
  const { next } = guide;
  view.card("step", running
    ? {
        title: next ? titleOf(next.name) : "Finished",
        from: next ? `Tile ${next.x}, ${next.y}, height ${next.z}` : guide.title,
        status: `${done} of ${guide.steps.length} placed`,
        line: next ? guide.status[next.key].wrong : skipped.size ? `${skipped.size} skipped` : "",
        buttons: [["Stop", stopGuide], next && ["Skip", skip]].filter(Boolean),
      }
    : {
        title: record ? record.title : "Nothing saved",
        from: record ? `${record.floor.length} furni${record.part ? `, ${record.area?.w} x ${record.area?.h}` : ""}` : "",
        status: !ext.game.room ? "Not in a room" : "",
        tone: INK.amber,
        line: record?.wall.length ? `${record.wall.length} wall items are left out` : "",
        buttons: !record || !ext.game.room ? [] : [["Pick tile", act(() => begin("pick"))], record.floor.length && ["Same tiles", act(() => begin("same"))]].filter(Boolean),
      });
}

const view = new View({
  id: "build_guide",
  title: "Build guide",
  width: 620,
  pages: {
    guide: {
      xml: (w, h) =>
        about(0, 0, w, "step", "none") + menu(0, ROW + 1, w - 128, "record") + action(w - 120, ROW, 120, "file", "Open file", "", 26) +
        table(0, LIST, w, h - LIST, "steps"),
      setUp(view) {
        view.menu("record", () => (state.records.length ? state.records.map((record) => [record.id, cut(record.title, 400)]) : [["", "Nothing saved"]]), {
          get: () => chosen()?.id ?? "",
          set: (id) => {
            stopGuide();
            state.chosen = id;
          },
        });
        view.onClick("file", pickFile);
        view.table("steps", [["Furni", ({ name }) => cut(titleOf(name), 200), 0.42], ["Tile", ({ x, y }) => `${x}, ${y}`, 0.13], ["Height", ({ z }) => z, 0.13], ["", stateOf, 0.32]], ({ key }) => key);
      },
      draw(page) {
        card();
        page.tables.steps.show(guide.steps, guide.next);
      },
    },
  },
  head: () => ["Build guide", ext.game.room && room.id ? roomName() : ""],
  watch: [state, guide, ext.game],
  command: ":guide",
  onOpen: act(load),
});
