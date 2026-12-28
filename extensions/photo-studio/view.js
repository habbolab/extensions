const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, takePhoto, showPicture, SAVES, fileName, download, fileSize } = ext.parts;
const { about, checkbox, menu, well, picture, CARD } = xml;

const OPTIONS = CARD + 8;
const PREVIEW = OPTIONS + 32;
const BOXES = [["avatars", "Avatars"], ["walls", "Walls"], ["background", "Background"]];

const options = ext.state({ avatars: true, walls: true, background: true, scale: 1 }, { persist: true });
// { canvas, holds, blob, room, version } of the photo in the window.
const state = ext.state({ photo: null });
let version = 0;

function take() {
  state.photo = null;
  if (!roomId()) return;
  const canvas = takePhoto(options);
  const { furni, wallItems, users } = ext.game.room;
  const holds = `${furni.length + wallItems.length} furni, ${users.length} avatars`;
  const photo = { canvas, holds, blob: null, room: roomName(), version: ++version };
  state.photo = photo;
  canvas.toBlob(ext.guard((blob) => state.photo === photo && (state.photo = { ...photo, blob }), "writing the picture"));
}
const retake = ext.guard(take, "taking a photo");
options.watch(() => view.isOpen && retake());
onVisit((named) => !named && (state.photo = null));

async function copy() {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": state.photo.blob })]);
  ext.ui.toast("Copied the photo");
}
const save = () => download(state.photo.blob, fileName(state.photo.room, "png"));
const buttons = () => {
  if (!roomId()) return [];
  if (!state.photo?.blob) return [["Take photo", retake]];
  return [...(SAVES ? [["Save", save]] : []), ["Copy", ext.guard(copy, "copying the photo")], ["Take again", retake]];
};

const pages = {
  photo: {
    xml: (w, h) =>
      about(0, 0, w, "photo", "none") +
      BOXES.map(([key, caption], at) => checkbox(at * 110, OPTIONS + 1, 104, key, caption)).join("") +
      menu(w - 120, OPTIONS, 120, "scale") +
      well(0, PREVIEW, w, h - PREVIEW, "preview_well", picture(6, 6, w - 12, h - PREVIEW - 12, "preview")),
    setUp(view) {
      for (const [key] of BOXES) view.box(key, options.ref(key));
      view.menu("scale", [[1, "1x pixels"], [2, "2x pixels"]], options.ref("scale"));
    },
    draw(view) {
      const { photo } = state;
      view.card("photo", {
        title: photo ? `${photo.canvas.width} x ${photo.canvas.height} pixels` : roomId() ? "No photo" : "No room",
        from: photo?.blob ? `PNG, ${fileSize(photo.blob)}` : "",
        counts: photo?.holds,
        status: !photo ? "" : photo.blob ? "Ready" : "Writing",
        tone: photo?.blob ? INK.green : INK.soft,
        buttons: buttons(),
      });
      showPicture(view, "preview", photo?.canvas, photo?.version);
    },
  },
};

const view = new View({
  id: "photo_studio",
  title: "Photo studio",
  pages,
  head: () => ["Photo studio", roomId() ? roomName() : "No room"],
  watch: [ext.game, state, options, { watch: onVisit }],
  command: ":studio",
  onOpen: () => retake(),
});
ext.parts.view = view;
