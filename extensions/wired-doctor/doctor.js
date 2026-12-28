const ext = oc.extension();
const { View, xml, INK, cut, work, stop, room, roomName, watchRoom, whole, kindOf, stacksOf, shortName, examine, canRead, forget } = ext.parts;

const LIST = xml.CARD + 8;
const state = ext.state({ stack: "", found: null });
const stacks = () => (room.complete ? stacksOf(room.floor) : []);
const picked = () => stacks().find(({ key }) => key === state.stack) ?? null;
const unpick = () => Object.assign(state, { stack: "", found: null });
const many = (number, one, more = `${one}s`) => `${number} ${number === 1 ? one : more}`;

const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    ext.ui.toast(error.message);
  }
}, "a button");

// Counts the examinations, so one that was overtaken does not show its result.
let visit = 0;
const look = act(async () => {
  if (work.busy) return;
  const stack = picked();
  if (!stack || !canRead()) return;
  const at = ++visit;
  state.found = null;
  const found = await examine(stack);
  if (at === visit && state.stack === stack.key) state.found = found;
});
function choose(key) {
  if (work.busy) return ext.ui.toast("Still reading");
  Object.assign(state, { stack: key, found: null });
  look();
}
const again = () => {
  forget();
  look();
};

ext.packets.intercept("out", "ClickFurni", ({ args: [id] }) => {
  const item = view.isOpen && room.floor.get(Number(id));
  if (item && kindOf(item.name) && !work.busy) choose(`${item.x}, ${item.y}`);
});
ext.packets.intercept("out", ["UpdateTrigger", "UpdateAction", "UpdateCondition", "UpdateAddon", "UpdateSelector", "UpdateVariable"], ({ args: [id] }) => {
  forget(id);
  state.found = null;
});
watchRoom((type) => {
  if (type === "room") {
    visit++;
    forget();
    if (work.busy) stop();
    unpick();
  }
  view.render();
});

const verdict = () => {
  if (work.busy) return [`Reading ${work.done} of ${work.total}`, INK.amber];
  if (!canRead()) return ["No rights to read the wired", INK.amber];
  if (!state.found) return state.stack ? ["Not checked", INK.soft] : ["", INK.soft];
  const [stops, wrong] = ["stops", "false"].map((level) => state.found.filter((row) => row.level === level).length);
  if (stops) return [`${many(stops, "problem")}${wrong ? `, ${wrong} false now` : ""}`, INK.red];
  return wrong ? [`${wrong} false now`, INK.amber] : ["Nothing found", INK.green];
};
function card() {
  const stack = picked();
  const [status, tone] = verdict();
  const read = act(whole);
  view.card("stack", {
    title: !ext.game.room ? "Not in a room" : stack ? `Stack at ${stack.key}` : !room.complete ? "Room not read" : stacks().length ? "No stack picked" : "No wired here",
    from: stack ? stack.boxes.map(({ name }) => shortName(name)).join(", ") : "",
    status: ext.game.room ? status : "",
    tone,
    buttons: !ext.game.room ? [] : !room.complete ? [["Read room", read]] : work.busy ? [["Stop", stop]] : stack && canRead() ? [["Check again", again], ["Walk there", () => ext.game.walk(stack.x, stack.y)]] : [],
  });
}

const MARK = { stops: "Problem", false: "False now", note: "Note" };
const view = new View({
  id: "wired_doctor",
  title: "Wired doctor",
  pages: {
    doctor: {
      xml: (w, h) => {
        const left = 190;
        return xml.about(0, 0, w, "stack", "none") + xml.heading(2, LIST, "Stacks") + xml.heading(left + 10, LIST, "Found") +
          xml.table(0, LIST + 22, left, h - LIST - 22, "stacks") + xml.table(left + 8, LIST + 22, w - left - 8, h - LIST - 22, "found");
      },
      setUp(page) {
        page.table("stacks", [["Tile", ({ key }) => key, 0.55], ["Boxes", ({ boxes }) => boxes.length, 0.45]], ({ key }) => key, ({ key }) => choose(key));
        page.table("found", [["", ({ level }) => MARK[level], 0.16], ["Box", ({ box }) => cut(box, 130), 0.26], ["What", ({ text }) => text, 0.58]], ({ key }) => key);
      },
      draw(page) {
        card();
        page.tables.stacks.show(stacks(), picked());
        page.tables.found.show((state.found ?? []).map((row, key) => ({ ...row, key })), null);
      },
    },
  },
  head: () => ["Wired doctor", room.id && ext.game.room ? `${roomName()}, ${many(stacks().length, "stack")}` : ""],
  watch: [state, work, ext.game],
  command: ":doctor",
});
ext.packets.intercept("in", "WiredPermissions", () => view.render());
