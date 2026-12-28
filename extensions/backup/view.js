const ext = oc.extension();
const { View, xml, readAll, restore, readBackup, writeBackup, acts, same, holds, many } = ext.parts;
const { table } = xml;
const { action } = ext.ui.xml;

// A program that shows openclient can not save files.
const SAVES = !globalThis.openclientLaunch;

// `file` is what is opened, or null when what is here is shown. `off` are the rows that are left out.
const state = ext.state({ here: [], file: null, off: {}, busy: "", note: "" });

const rows = () => state.file?.entries ?? state.here;
const chosen = () => rows().filter((entry) => !state.off[entry.id] && stateOf(entry) !== "Same");
function stateOf(entry) {
  if (!state.file) return "";
  const have = state.here.find((each) => each.id === entry.id);
  if (!have) return "New";
  return same(have, entry) ? "Same" : "Replaces yours";
}

const read = async () => (state.here = await readAll());

// One thing at a time, and what goes wrong is said in the window.
async function work(label, run) {
  if (state.busy) return;
  Object.assign(state, { busy: label, note: "" });
  try {
    await run();
  } catch (error) {
    state.note = error.message;
  }
  state.busy = "";
}

const backupText = () => writeBackup(chosen());

const save = () =>
  work("Saving", async () => {
    await read();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([backupText()], { type: "application/json" }));
    link.download = `openclient-extensions-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    state.note = `Saved ${many(chosen().length, "extension")}`;
  });
const copy = () =>
  work("Copying", async () => {
    await read();
    await navigator.clipboard.writeText(backupText());
    state.note = `Copied ${many(chosen().length, "extension")}`;
  });

const load = (file) =>
  work("Reading", async () => {
    const { made, extensions } = readBackup(await file.text());
    await read();
    Object.assign(state, { file: { name: file.name, made, entries: extensions }, off: {} });
  });
function pickFile() {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
  input.addEventListener("change", ext.guard(() => input.files[0] && load(input.files[0]), "opening a file"));
  input.click();
}
const close = () => Object.assign(state, { file: null, off: {}, note: "" });

const listed = (entries) => entries.map((entry) => entry.name).join(", ");

const bring = () =>
  work("Importing", async () => {
    await read();
    const picked = chosen();
    if (!picked.length) return;
    const replaced = picked.filter((entry) => stateOf(entry) === "Replaces yours");
    const added = picked.filter((entry) => stateOf(entry) === "New");
    const lines = [
      replaced.length && `Replaces your data of: ${listed(replaced)}`,
      added.length && `Adds: ${listed(added)}`,
      picked.some(acts) && "Triggers, scripts and greetings come in turned off.",
    ].filter(Boolean);
    if (!(await ext.ui.confirm(lines.join("\n\n"), { title: "Import", yes: "Import" }))) return;
    let done = 0;
    for (const entry of picked) {
      state.busy = `Importing ${++done} of ${picked.length}`;
      await restore(entry);
    }
    await read();
    close();
    state.note = `Imported ${many(done, "extension")}`;
  });

const view = new View({
  id: "backup",
  title: "Backup",
  width: 600,
  height: 500,
  command: ":backup",
  watch: state,
  head: () => ["Backup", state.busy || state.note || (state.file ? `${state.file.name}, made ${state.file.made.slice(0, 10)}` : `${many(state.here.length, "extension")} with data`)],
  onOpen: () => {
    Object.assign(state, { file: null, off: {}, note: "" });
    work("Reading", read);
  },
  pages: {
    list: {
      xml: (w, h) =>
        table(0, 0, w, h - 34, "entries") +
        action(0, h - 27, 120, "save", SAVES ? "Save file" : "Copy", "green") + action(128, h - 27, 120, "open", "Open a file") +
        action(0, h - 27, 120, "bring", "Import", "green") + action(128, h - 27, 120, "close", "Cancel") + action(w - 80, h - 27, 80, "all", "All"),
      setUp: (view) => {
        view.table(
          "entries",
          [["", (entry) => (stateOf(entry) === "Same" || state.off[entry.id] ? "-" : "Yes"), 0.08], ["Extension", (entry) => entry.name, 0.37], ["Holds", holds, 0.35], ["", stateOf, 0.2]],
          (entry) => entry.id,
          () => {},
        );
        view.tables.entries.view.onRowClickedCallback = ext.guard((row) => {
          const id = row?.data.item.id;
          if (id) state.off = { ...state.off, [id]: !state.off[id] };
        }, "a click on a row");
        view.onClick("save", SAVES ? save : copy);
        view.onClick("open", pickFile);
        view.onClick("bring", bring);
        view.onClick("close", close);
        view.onClick("all", () => (state.off = Object.values(state.off).some(Boolean) ? {} : Object.fromEntries(rows().map((entry) => [entry.id, true]))));
      },
      draw: (view) => {
        view.tables.entries.show(rows());
        for (const [name, file] of [["save", false], ["open", false], ["bring", true], ["close", true]]) view.show(name, Boolean(state.file) === file);
        view.write("all", Object.values(state.off).some(Boolean) ? "All" : "None");
      },
    },
  },
});

ext.parts = { ...ext.parts, load };
