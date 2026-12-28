const ext = oc.extension();
const { View, xml, KINDS, state, windows, hold, readWindows, press, record, stopRecording, add, change, remove, shift } = ext.parts;
const { field, table, menu, checkbox, action } = xml;

const picked = ext.state({ id: 0 });
const current = () => state.buttons.find((each) => each.id === picked.id) ?? null;
const set = (changes) => current() && change(picked.id, changes);
const ref = (key) => ({ get: () => current()?.[key] ?? "", set: (value) => set({ [key]: value }) });

const targetName = (button) => (button.kind === "open" ? (windows.list.find((each) => each.id === button.target)?.name ?? "-") : button.text || "-");
const kindName = (kind) => KINDS.find(([id]) => id === kind)?.[1] ?? "";

// What is typed is kept; the fields are only filled when another button is chosen.
let filled = null;
function fillFields(view) {
  const button = current();
  const key = button ? `${button.id}` : "";
  if (key === filled) return;
  filled = key;
  view.fill("name", button?.name ?? "");
  view.fill("text", button?.text ?? "");
}

function drawEditor(view) {
  if (!current()) picked.id = state.buttons[0]?.id ?? 0;
  const button = current();
  view.tables.buttons.show(state.buttons, button);
  fillFields(view);
  const opens = button?.kind === "open";
  for (const [name, on] of [["name_box", button], ["kind", button], ["window", opens], ["text_box", button && !opens], ["key", button], ["test", button], ["up", button], ["down", button], ["remove", button]])
    view.show(name, Boolean(on));
  view.write("key", hold.recording ? "Press the keys" : button?.key || "Set a hotkey");
  view.show("unset", Boolean(button?.key));
  view.check("shown", state.shown);
}

const box = (x, y, w, name, hint) => ext.ui.xml.container(x, y, w, 24, `${name}_box`, field(0, 0, w, name, hint));

const view = new View({
  id: "toolbar",
  title: "My bar buttons",
  menu: "My bar",
  width: 560,
  height: 480,
  watch: [state, windows, hold, picked],
  head: () => ["My bar", state.buttons.length === 1 ? "1 button" : `${state.buttons.length} buttons`],
  onOpen: () => {
    filled = null;
    ext.guard(readWindows, "reading the windows")();
  },
  pages: {
    buttons: {
      xml: (w, h) =>
        table(0, 0, w, h - 104, "buttons") +
        box(0, h - 96, 150, "name", "Name") + menu(158, h - 96, 120, "kind") + menu(286, h - 96, w - 286, "window") + box(286, h - 96, w - 286, "text", "Line or command") +
        action(0, h - 64, 150, "key", "Set a hotkey") + action(158, h - 64, 60, "unset", "Clear") + action(226, h - 64, 60, "test", "Try") + checkbox(w - 120, h - 62, 120, "shown", "Show the bar") +
        action(0, h - 30, 100, "add", "New button", "green") + action(108, h - 30, 60, "up", "Up") + action(176, h - 30, 60, "down", "Down") + action(w - 90, h - 30, 90, "remove", "Remove", "red"),
      setUp: (view) => {
        view.table("buttons", [["Button", (item) => item.name, 0.3], ["Does", (item) => kindName(item.kind), 0.16], ["What", targetName, 0.34], ["Hotkey", (item) => item.key || "-", 0.2]], (item) => item.id, (item) => {
          stopRecording();
          picked.id = item.id;
        });
        view.menu("kind", KINDS, ref("kind"));
        view.menu("window", () => [["", "Choose a window"], ...windows.list.map((each) => [each.id, each.name])], {
          get: () => current()?.target ?? "",
          // A button that was not named takes the name of its window.
          set: (target) => {
            const name = windows.list.find((each) => each.id === target)?.name;
            const unnamed = /^Button \d+$/.test(current()?.name ?? "");
            set({ target, ...(unnamed && name && { name }) });
            if (unnamed && name) view.fill("name", name);
          },
        });
        view.typed("name", (name) => set({ name }));
        view.typed("text", (text) => set({ text }));
        view.onClick("key", () => (hold.recording ? stopRecording() : record((key) => set({ key }))));
        view.onClick("unset", () => set({ key: "" }));
        view.onClick("test", () => ext.guard(press, "trying a button")(current()));
        view.onClick("add", () => (picked.id = add() ?? picked.id));
        view.onClick("up", () => shift(picked.id, -1));
        view.onClick("down", () => shift(picked.id, 1));
        view.onClick("remove", () => remove(picked.id));
        view.box("shown", { get: () => state.shown, set: (on) => (state.shown = on) });
      },
      draw: drawEditor,
    },
  },
});

ext.parts = { ...ext.parts, edit: () => view.open() };
