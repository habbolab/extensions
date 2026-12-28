const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, showPicture, newCanvas, SAVES, fileName, download, photos, folders, KINDS, pictureOf, removePhoto, addFolder, renameFolder, removeFolder, search, dayOf, readRoom, readOwn, snap, keepLater } = ext.parts;
const { about, menu, field, well, picture, table, action, line, CARD } = xml;

const TOP = CARD + 8;
const SIDE = 250;
const EVERY = "*";

const state = ext.state({ folder: EVERY, find: "", photo: "", busy: "", status: "", named: "" });
const inFolders = () => [[EVERY, "All photos"], ...folders.map(({ name }) => [name, name])];
const shown = () => search(state.folder, state.find);
const chosen = () => {
  const list = shown();
  return list.find((photo) => photo.id === state.photo) ?? list[0] ?? null;
};

// The picture of the chosen photo, read from the database once. null while it is not there.
const loaded = { id: null, canvas: null, blob: null, version: 0 };
async function load(photo) {
  const id = photo?.id ?? "";
  if (loaded.id === id) return;
  Object.assign(loaded, { id, canvas: null, blob: null, version: loaded.version + 1 });
  const blob = id && (await pictureOf(id));
  if (!blob || loaded.id !== id) return view.render();
  const image = await createImageBitmap(blob);
  if (loaded.id !== id) return;
  const canvas = newCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  Object.assign(loaded, { canvas, blob, version: loaded.version + 1 });
  view.render();
}
// A picture came in after it was looked for.
ext.parts.drawAgain = (id) => {
  if (loaded.id === id && !loaded.canvas) loaded.id = null;
  view.render();
};

const pngBlob = () => new Promise((done, failed) => loaded.canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The picture could not be written")))));
const copy = ext.guard(async () => {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": await pngBlob() })]);
  ext.ui.toast("Copied the photo");
}, "copying the photo");
const save = ext.guard(async (photo) => download(await pngBlob(), fileName(photo.room || photo.by || "photo", "png")), "saving the photo");
async function remove(photo) {
  const yes = await ext.ui.confirm("Take this photo out of the album? The photo furni in the hotel stays.", { title: "Remove photo", yes: "Remove", no: "Keep" });
  if (!yes) return;
  await removePhoto(photo);
  Object.assign(state, { photo: "", status: "Removed" });
}

async function run(what, task) {
  if (state.busy) return;
  Object.assign(state, { busy: what, status: "" });
  try {
    state.status = await task();
  } catch (error) {
    state.status = error.message;
  } finally {
    state.busy = "";
  }
}
const found = (count) => (count ? `${count} new ${count === 1 ? "photo" : "photos"}` : "No new photos");
const fromInventory = () => run("Reading your inventory", async () => found(await readOwn()));
const fromRoom = () => run("Looking at the walls", async () => found(readRoom()));
const take = () => run("Taking a snap", async () => {
  const id = await snap();
  Object.assign(state, { photo: id, folder: EVERY, find: "" });
  return "Snap added";
});

const album = {
  xml: (w, h) => {
    const x = SIDE + 8;
    return (
      about(0, 0, w, "photo", "none") +
      menu(0, TOP, SIDE, "folder") + field(0, TOP + 30, SIDE, "find", "Search") +
      table(0, TOP + 62, SIDE, h - TOP - 126, "photos") +
      action(0, h - 58, SIDE, "inventory", "Read inventory", "green", 28) +
      action(0, h - 28, 122, "room", "This room", "", 28) + action(128, h - 28, 122, "snap", "Snap room", "", 28) +
      well(x, TOP, w - x, h - TOP - 32, "preview_well", picture(6, 6, w - x - 12, h - TOP - 44, "preview")) +
      line(x, h - 20, 70, "move_caption", { ink: INK.text }) + menu(x + 74, h - 24, w - x - 74, "move")
    );
  },
  setUp(view) {
    view.setText("move_caption", "In folder");
    view.menu("folder", inFolders, state.ref("folder"));
    view.menu("move", () => [["", "None"], ...folders.map(({ name }) => [name, name])], {
      get: () => chosen()?.folder ?? "",
      set: (name) => {
        const photo = chosen();
        if (photo) photos.update((each) => each.id === photo.id, { folder: name });
      },
    });
    view.table("photos", [["Date", ({ time }) => dayOf(time), 0.45], ["From", ({ room, by }) => room || by, 0.55]], ({ id }) => id, ({ id }) => Object.assign(state, { photo: id, status: "" }));
    view.typed("find", (value) => Object.assign(state, { find: value, status: "" }));
    view.onClick("inventory", fromInventory);
    view.onClick("room", fromRoom);
    view.onClick("snap", take);
  },
  draw(view) {
    const photo = chosen();
    view.tables.photos.show(shown(), photo);
    load(photo);
    view.show("room", Boolean(roomId()));
    view.show("snap", Boolean(roomId()));
    view.show("move", Boolean(photo));
    view.show("move_caption", Boolean(photo));
    const count = shown().length;
    view.card("photo", {
      title: photo ? photo.caption || photo.room || (photo.by && `By ${photo.by}`) || "Photo" : photos.length ? "Nothing found" : "No photos yet",
      from: photo ? [dayOf(photo.time), photo.by && `by ${photo.by}`].filter(Boolean).join(", ") : "",
      status: state.busy || state.status || (photo ? KINDS[photo.kind] : ""),
      tone: state.busy ? INK.amber : INK.green,
      counts: photo ? (loaded.canvas ? `${loaded.canvas.width} x ${loaded.canvas.height} pixels` : "No picture") : "",
      line: `${count} of ${photos.length} ${photos.length === 1 ? "photo" : "photos"}`,
      buttons: [
        ...(loaded.canvas ? [["Copy", copy], ...(SAVES ? [["Save", () => save(photo)]] : [])] : photo?.url ? [["Get picture", () => keepLater(photo.id, photo.url)]] : []),
        ...(photo ? [["Remove", () => remove(photo)]] : []),
      ],
    });
    showPicture(view, "preview", loaded.canvas, loaded.version);
  },
};

const chosenFolder = () => folders.find(({ name }) => name === state.named)?.name ?? "";
const countIn = (name) => photos.filter((photo) => photo.folder === name).length;
const folderPage = {
  xml: (w, h) =>
    about(0, 0, w, "folders", "none") +
    field(0, TOP, w - 216, "name", "Name of a folder") + action(w - 208, TOP - 2, 100, "make", "New", "green", 28) + action(w - 100, TOP - 2, 100, "rename", "Rename", "", 28) +
    table(0, TOP + 32, w, h - TOP - 32, "folder_list"),
  setUp(view) {
    view.table("folder_list", [["Folder", ({ name }) => name, 0.75], ["Photos", ({ name }) => countIn(name), 0.25]], ({ name }) => name, ({ name }) => (state.named = name));
    view.typed("name");
    const put = (change) => {
      const made = change(view.valueOf("name"));
      if (!made) return ext.ui.toast("Give another name");
      view.fill("name", "");
      state.named = made;
    };
    view.onClick("make", () => put(addFolder));
    view.onClick("rename", () => chosenFolder() && put((name) => {
      const from = chosenFolder();
      const made = renameFolder(from, name);
      if (made && state.folder === from) state.folder = made;
      return made;
    }));
  },
  draw(view) {
    const name = chosenFolder();
    view.tables.folder_list.show(folders.toArray(), folders.find((folder) => folder.name === name) ?? null);
    view.show("rename", Boolean(name));
    view.card("folders", {
      title: name || (folders.length ? "No folder picked" : "No folders"),
      from: name ? `${countIn(name)} ${countIn(name) === 1 ? "photo" : "photos"}` : "",
      buttons: name
        ? [["Show", () => (Object.assign(state, { folder: name, find: "" }), view.go("photos"))], ["Delete", () => {
            removeFolder(name);
            if (state.folder === name) state.folder = EVERY;
            state.named = "";
          }]]
        : [],
    });
  },
};

const view = new View({
  id: "photo_album",
  title: "Photo album",
  sections: [["photos", "Photos"], ["folders", "Folders"]],
  pages: { photos: album, folders: folderPage },
  head: () => ["Photo album", roomId() ? roomName() : "No room"],
  watch: [ext.game, state, photos, folders, { watch: onVisit }],
  command: ":album",
  onOpen: () => roomId() && readRoom(),
});
ext.parts.view = view;
