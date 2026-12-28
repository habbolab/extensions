const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, takePhoto, showPicture, newCanvas, roomColours, SAVES, fileName, download, WIDTH, HEIGHT, FRAMES, FITS, stickerAt, boxOf, drawCard, MOST, POSES, SOURCES, choicesOf, pictureOf, stickerOf, nextSize, within } = ext.parts;
const { node, about, menu, line, field, well, picture, table, checkbox, action, CARD } = xml;

const TOP = CARD + 8;
const SIDE = 216;

const options = ext.state({ frame: "white", fit: "fill", people: true, pose: "stand", source: "people" }, { persist: true });
// What is on the card: the photo and the words. `stamp` changes with every change of the card.
const state = ext.state({ photo: null, room: "", title: "", message: "", find: "", choice: "", picked: -1, stamp: 0 });
let stickers = [];
const changed = () => state.stamp++;

function take() {
  if (!roomId()) return;
  const canvas = takePhoto({ avatars: options.people, walls: true, background: true, scale: 1 });
  Object.assign(state, { photo: canvas, room: roomName() });
  state.title ||= roomName().startsWith("Room ") ? "" : `Greetings from ${roomName()}`;
  changed();
}
const retake = ext.guard(take, "taking a photo");
options.watch(() => changed());
let asked = options.people;
options.watch(() => {
  if (asked === options.people) return;
  asked = options.people;
  if (view.isOpen) retake();
});
// The name of a room is known a little after it is entered.
onVisit((named) => named && view.render());

// The card as it is now, drawn once for every change.
const card = newCanvas(WIDTH, HEIGHT);
let drawn = -1;
function current() {
  if (drawn !== state.stamp) {
    drawCard(card, { photo: state.photo, back: `#${(roomColours().back & 0xffffff).toString(16).padStart(6, "0")}`, frame: options.frame, fit: options.fit, title: state.title, message: state.message, stickers });
    drawn = state.stamp;
  }
  return card;
}

const blobOf = () => new Promise((done, failed) => current().toBlob((blob) => (blob ? done(blob) : failed(new Error("The card could not be written")))));
const copy = ext.guard(async () => {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": await blobOf() })]);
  ext.ui.toast("Copied the card");
}, "copying the card");
const save = ext.guard(async () => download(await blobOf(), fileName(`postcard-${state.room}`, "png")), "saving the card");
const exports = () => (state.photo ? [["Copy", copy], ...(SAVES ? [["Save", save]] : [])] : []);

// The card in a picture of the window, with a box around the picked sticker.
function preview(view, name) {
  const element = view.find(name);
  if (!element) return;
  if (!state.photo) return showPicture(view, name, null);
  const shown = newCanvas(element.width, element.height);
  const share = Math.min(element.width / WIDTH, element.height / HEIGHT);
  Object.assign(shown, { width: Math.round(WIDTH * share), height: Math.round(HEIGHT * share) });
  const pen = shown.getContext("2d", { willReadFrequently: true });
  pen.drawImage(current(), 0, 0, shown.width, shown.height);
  const picked = name === "placing" && stickers[state.picked];
  if (picked) {
    const box = boxOf(picked);
    pen.lineWidth = 2;
    for (const [colour, more] of [["#000000", 2], ["#ffffff", 0]]) {
      pen.strokeStyle = colour;
      pen.strokeRect(box.x * share - more, box.y * share - more, box.width * share + 2 * more, box.height * share + 2 * more);
    }
  }
  showPicture(view, name, shown, `${state.stamp} ${picked ? state.picked : ""}`);
}

// A click picks the sticker there, or brings the picked one there.
function press(view, name, event) {
  const element = view.find(name);
  if (!element || !state.photo) return;
  const share = Math.min(element.width / WIDTH, element.height / HEIGHT);
  const x = (event.localX - (element.width - Math.round(WIDTH * share)) / 2) / share;
  const y = (event.localY - (element.height - Math.round(HEIGHT * share)) / 2) / share;
  const hit = stickerAt(stickers, x, y);
  const picked = stickers[state.picked];
  if (hit && hit !== picked) state.picked = stickers.indexOf(hit);
  else if (picked) Object.assign(picked, within(x, y));
  changed();
}

async function add(row) {
  if (!row || stickers.length >= MOST) return;
  try {
    const canvas = await pictureOf(row, options.pose);
    stickers.push(stickerOf(canvas, row.name, stickers.length));
    state.picked = stickers.length - 1;
    changed();
  } catch (error) {
    ext.ui.toast(error.message);
  }
}
function edit(change) {
  const sticker = stickers[state.picked];
  if (!sticker) return;
  change(sticker);
  changed();
}
const remove = () => edit(() => {
  stickers.splice(state.picked, 1);
  state.picked = stickers.length - 1;
});

const front = {
  xml: (w, h) =>
    about(0, 0, w, "front", "none") +
    line(0, TOP + 4, 46, "frame_caption", { ink: INK.text }) + menu(50, TOP, 130, "frame") +
    line(196, TOP + 4, 46, "fit_caption", { ink: INK.text }) + menu(240, TOP, 130, "fit") +
    checkbox(388, TOP + 1, 150, "people", "People in photo") +
    field(0, TOP + 32, Math.floor((w - 8) / 2), "title", "Title") + field(Math.floor((w - 8) / 2) + 8, TOP + 32, w - Math.floor((w - 8) / 2) - 8, "message", "Message") +
    well(0, TOP + 64, w, h - TOP - 64, "front_well", picture(6, 6, w - 12, h - TOP - 76, "card_picture")),
  setUp(view) {
    view.setText("frame_caption", "Frame");
    view.setText("fit_caption", "Photo");
    view.menu("frame", Object.entries(FRAMES).map(([id, { name }]) => [id, name]), options.ref("frame"));
    view.menu("fit", FITS, options.ref("fit"));
    view.box("people", options.ref("people"));
    for (const name of ["title", "message"]) {
      view.fill(name, state[name]);
      view.typed(name, (value) => {
        state[name] = value.slice(0, 80);
        changed();
      });
    }
  },
  draw(view) {
    // The title can be given before its field was looked at.
    if (state.title && !view.valueOf("title")) view.fill("title", state.title);
    view.card("front", {
      title: state.photo ? state.title || state.room : roomId() ? "No photo" : "No room",
      from: state.photo ? `${WIDTH} x ${HEIGHT} pixels` : "",
      counts: stickers.length ? `${stickers.length} ${stickers.length === 1 ? "sticker" : "stickers"}` : "",
      status: state.photo ? "Ready" : roomId() ? "" : "Go into a room",
      tone: state.photo ? INK.green : INK.soft,
      buttons: [...exports(), ...(roomId() ? [["New photo", retake]] : [])],
    });
    preview(view, "card_picture");
  },
};

const sticking = {
  xml: (w, h) => {
    const x = SIDE + 8;
    return (
      about(0, 0, w, "sticker", "none") +
      menu(0, TOP, SIDE, "source") + field(0, TOP + 30, SIDE, "find", "Search") +
      table(0, TOP + 62, SIDE, h - TOP - 98, "choices") +
      menu(0, h - 28, SIDE - 80, "pose") + action(SIDE - 74, h - 30, 74, "add", "Add", "green", 28) +
      well(x, TOP, w - x, h - TOP, "placing_well", picture(6, 6, w - x - 12, h - TOP - 12, "placing") + node("region", { x: 6, y: 6, width: w - x - 12, height: h - TOP - 12, params: 17, style: 0, name: "placing_press", treshold: 0 }))
    );
  },
  setUp(view) {
    view.menu("source", SOURCES, options.ref("source"));
    view.menu("pose", POSES.map(([id, name]) => [id, name]), options.ref("pose"));
    view.table("choices", [["Name", ({ name }) => name, 1]], ({ key }) => key, ({ key }) => (state.choice = key));
    view.typed("find", (value) => (state.find = value));
    view.onClick("add", () => add(chosen()));
    view.onClick("placing_press", (event) => press(view, "placing", event));
  },
  draw(view) {
    view.tables.choices.show(choicesOf(options.source, state.find), chosen());
    view.show("pose", options.source === "people");
    const sticker = stickers[state.picked];
    view.card("sticker", {
      title: sticker?.name ?? "No stickers",
      from: sticker ? `${state.picked + 1} of ${stickers.length}, size ${sticker.size}` : "",
      status: stickers.length >= MOST ? "The card is full" : "",
      tone: INK.amber,
      line: sticker ? "Click the card to move it" : "",
      buttons: sticker ? [["Size", () => edit((each) => (each.size = nextSize(each)))], ["Flip", () => edit((each) => (each.flip = !each.flip))], ["Remove", remove]] : [],
    });
    preview(view, "placing");
  },
};
const chosen = () => {
  const rows = choicesOf(options.source, state.find);
  return rows.find((row) => row.key === state.choice) ?? rows[0] ?? null;
};

const view = new View({
  id: "postcard",
  title: "Postcard",
  sections: [["card", "Card"], ["stickers", "Stickers"]],
  pages: { card: front, stickers: sticking },
  head: () => ["Postcard", roomId() ? roomName() : "No room"],
  watch: [ext.game, state, options, { watch: onVisit }],
  command: ":postcard",
  onOpen: () => state.photo || retake(),
});
ext.parts.view = view;
