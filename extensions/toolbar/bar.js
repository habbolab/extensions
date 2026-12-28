const ext = oc.extension();
const { state, press, cut } = ext.parts;

const MOST_WIDE = 560;
// As the client's rows are spaced.
const GAP = 8;
const PAD = 14;

const pen = document.createElement("canvas").getContext("2d");
const widthOf = (name) => {
  pen.font = "12px Ubuntu, sans-serif";
  return Math.max(48, Math.min(140, Math.ceil(pen.measureText(name).width) + 24));
};

// The buttons in rows that fit the screen.
function rowsOf(buttons) {
  const room = Math.min(MOST_WIDE, innerWidth - 20) - 2 * PAD;
  const rows = [[]];
  let used = 0;
  for (const button of buttons) {
    const wide = widthOf(button.name);
    if (used && used + GAP + wide > room) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1).push({ ...button, wide });
    used += (used ? GAP : 0) + wide;
  }
  return rows;
}

let view = null;
let drawn = "";
let closing = false;

const close = () => {
  closing = true;
  view?.dispose();
  view = null;
  drawn = "";
  closing = false;
};

function draw() {
  if (!state.shown) return close();
  if (!ext.ui.windowManager || !ext.ui.desktop()) return;
  const buttons = [...state.buttons, { id: 0, name: "Edit" }];
  const rows = rowsOf(buttons);
  const key = JSON.stringify(rows);
  if (key === drawn && view?.isOpen) return;
  close();
  drawn = key;
  const used = rows.map((row) => row.reduce((sum, button) => sum + button.wide + GAP, -GAP));
  const width = Math.max(180, ...used.map((wide) => wide + 2 * PAD));
  view = ext.ui.window(
    { id: "bar", title: "My bar", width, x: 12, y: 80, onClose: () => closing || (state.shown = false) },
    (ui) =>
      rows.map((row, at) => {
        const run = (button) => (button.id ? press(state.buttons.find((each) => each.id === button.id)) : ext.parts.edit());
        const made = row.map((button) => ui.button(cut(button.name, button.wide - 16), () => run(button), { width: button.wide, kind: button.id ? "" : "green" }));
        // A row is set against the right; something that takes the rest puts it on the left.
        return ui.row(...made, ...(width - 2 * PAD - used[at] > GAP ? [ui.text("")] : []));
      }),
  );
  view.open();
}

const start = () => (ext.ui.windowManager && ext.ui.desktop() ? draw() : ext.setTimeout(start, 500));
state.watch(() => start());
ext.listen(window, "resize", () => start());
ext.setTimeout(start, 0);
ext.ui.command(":bar", () => (state.shown = !view?.isOpen));
