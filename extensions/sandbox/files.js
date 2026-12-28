const ext = oc.extension();
const { planNow, saved, recordOf, fileOf, openFile, editor } = ext.parts;

// The launcher cannot save files.
const SAVES = !globalThis.openclientLaunch;
const tiles = () => planNow().map.some((row) => /[^x]/.test(row));
const nameFor = (name) => name.trim().slice(0, 40) || "Sandbox";

function save(name) {
  if (!name.trim()) throw new Error("Give it a name");
  const plan = { name: nameFor(name), time: Date.now(), plan: planNow() };
  saved.remove((each) => each.name.toLowerCase() === plan.name.toLowerCase());
  saved.push(plan);
}
function exportFile(name) {
  if (!tiles()) throw new Error("There is no floor");
  const link = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([fileOf(recordOf(planNow(), nameFor(name)))], { type: "application/json" })),
    download: `${nameFor(name).replace(/[^\w -]+/g, "_")}.json`,
  });
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// Puts the room in the list of Super Room Tools, which keeps it in this browser.
const STORES = ["records", "builds", "variables", "projects", "texts"];
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
function toRoomTools(name) {
  if (!tiles()) throw new Error("There is no floor");
  return new Promise((done, failed) => {
    const request = indexedDB.open("openclient-room-tools", 1);
    request.onupgradeneeded = () => STORES.forEach((store) => request.result.createObjectStore(store, { keyPath: "id" }));
    request.onerror = () => failed(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const writing = database.transaction("records", "readwrite");
      writing.objectStore("records").put({ ...recordOf(planNow(), nameFor(name)), id: newId(), picture: "" });
      writing.oncomplete = () => done(database.close());
      writing.onerror = () => failed(writing.error);
    };
  });
}

function pickFile() {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json" });
  input.addEventListener("change", ext.guard(async () => {
    try {
      openFile(JSON.parse(await input.files[0].text()));
    } catch (error) {
      ext.ui.toast(error instanceof SyntaxError ? "That is not a room file" : error.message);
    }
  }, "opening a file"));
  input.click();
}

ext.parts = { ...ext.parts, SAVES, save, exportFile, toRoomTools, pickFile };
