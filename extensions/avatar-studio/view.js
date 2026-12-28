const ext = oc.extension();
const { View, xml, INK, SAVES, showPicture, fileName, download, fileSize, enlarge, renderAvatar, FRAME, POSTURES, GESTURES, DANCES, ACTIONS, DIRECTIONS, HEADS, SIGNS, SIZES, SHEETS, pose, chosen, person, whoChoices, poseNow, renderSheet, gifBlob, pngBlob, handItems, effectList } = ext.parts;
const { about, menu, line, field, well, picture, table, heading, CARD } = xml;

const TOP = CARD + 8;
const ROW = 29;
const LEFT = 232;
const MENUS = [
  ["who", "Who", whoChoices, chosen.ref("who")],
  ["posture", "Posture", POSTURES, pose.ref("posture")],
  ["direction", "Direction", DIRECTIONS, pose.ref("direction")],
  ["turned", "Head", HEADS, pose.ref("head")],
  ["gesture", "Face", GESTURES, pose.ref("gesture")],
  ["dance", "Dance", DANCES, pose.ref("dance")],
  ["action", "Action", ACTIONS, pose.ref("action")],
  ["sign", "Sign", SIGNS, pose.ref("sign")],
  ["size", "Size", SIZES, pose.ref("size")],
];

// What is drawn now: { key, result } or { key, error }, and the same for the sheet.
const state = ext.state({ avatar: null, sheet: null, find: "", effect: "" });
let frame = 0;
let version = 0;

const keyOf = (...values) => JSON.stringify(values);
function refresh(name, key, render) {
  if (state[name]?.key === key) return;
  state[name] = { key };
  const settle = (more) => state[name]?.key === key && (state[name] = { key, version: ++version, ...more });
  render().then(
    (result) => settle({ result }),
    (error) => {
      ext.log(error.message);
      settle({ error: error.message });
    },
  );
}

const nameNow = () => person()?.name ?? "avatar";
const copy = ext.guard(async (canvas) => {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": await pngBlob(canvas) })]);
  ext.ui.toast("Copied the picture");
}, "copying the picture");
const savePng = ext.guard(async (canvas, kind) => download(await pngBlob(canvas), fileName(`${nameNow()}-${kind}`, "png")), "saving the picture");
const saveGif = ext.guard(() => {
  const blob = gifBlob(state.avatar.result.frames, pose.size);
  download(blob, fileName(`${nameNow()}-moving`, "gif"));
  ext.ui.toast(`Saved a GIF of ${fileSize(blob)}`);
}, "saving the GIF");

function cardOf(view, name, shown, words, buttons) {
  view.card(name, {
    title: words,
    from: shown?.size ?? "",
    status: shown?.error ?? (shown?.ready ? "See through background" : "Drawing"),
    tone: shown?.error ? INK.red : shown?.ready ? INK.green : INK.soft,
    buttons,
  });
}

const poses = {
  xml: (w, h) => {
    // One column of menus, or two in a low window.
    const tall = h - TOP >= MENUS.length * ROW;
    const rows = tall ? MENUS.length : Math.ceil(MENUS.length / 2);
    const [column, caption, wide] = tall ? [0, 76, 144] : [168, 58, 102];
    const left = tall ? LEFT : 2 * column;
    return (
      about(0, 0, w, "avatar", "none") +
      MENUS.map(([name], at) => {
        const [x, y] = [Math.floor(at / rows) * column, TOP + (at % rows) * ROW];
        return line(x, y + 4, caption - 6, `${name}_caption`, { ink: INK.text }) + menu(x + caption, y, wide, name);
      }).join("") +
      well(left, TOP, w - left, h - TOP, "stage_well", picture(6, 6, w - left - 12, h - TOP - 12, "stage"))
    );
  },
  setUp(view) {
    for (const [name, caption, choices, ref] of MENUS) {
      view.setText(`${name}_caption`, caption);
      view.menu(name, choices, ref);
    }
  },
  draw(view) {
    const wanted = poseNow();
    if (wanted.figure) refresh("avatar", keyOf(wanted), () => renderAvatar(wanted));
    const { result, error } = state.avatar ?? {};
    const still = result && enlarge(result.frames[0], pose.size);
    cardOf(view, "avatar", { ready: result, error, size: still && `${still.width} x ${still.height} pixels${result.frames.length > 1 ? `, ${result.frames.length} frames` : ""}` }, person()?.name ?? "No avatar", [
      ...(result ? [["Copy", () => copy(still)], ...(SAVES ? [["Save PNG", () => savePng(still, "picture")], ...(result.frames.length > 1 ? [["Save GIF", saveGif]] : [])] : [])] : []),
    ]);
    animate(view);
  },
};

// The preview, as large as fits in whole pixels.
function animate(view) {
  const element = view.find("stage");
  const { result, version: drawn } = state.avatar ?? {};
  if (!element) return;
  if (!result) return showPicture(view, "stage", null);
  const times = Math.max(1, Math.min(4, Math.floor(Math.min(element.width / result.width, element.height / result.height))));
  const at = frame % result.frames.length;
  showPicture(view, "stage", enlarge(result.frames[at], times), `${drawn} ${at} ${times}`);
}

const items = {
  xml: (w, h) => {
    const half = Math.floor((w - 8) / 2);
    return (
      about(0, 0, w, "items", "none") +
      [["hand", "Hand item", 0], ["effect", "Effect", half + 8]]
        .map(([name, caption, x]) => heading(x, TOP, caption) + field(x, TOP + 20, half, `${name}_find`, "Search") + table(x, TOP + 52, half, h - TOP - 52, `${name}_list`))
        .join("")
    );
  },
  setUp(view) {
    for (const [name, key] of [["hand", "find"], ["effect", "effect"]]) {
      view.table(`${name}_list`, [["No.", ({ id }) => id || "", 0.22], ["Name", ({ name }) => name, 0.78]], ({ id }) => id, ({ id }) => (pose[name] = id));
      view.typed(`${name}_find`, (value) => (state[key] = value));
    }
  },
  draw(view) {
    const lists = {};
    for (const [name, key, all] of [["hand", "find", handItems()], ["effect", "effect", effectList()]]) {
      const find = state[key].trim().toLowerCase();
      const rows = [{ id: 0, name: "None" }, ...all.filter((row) => `${row.id} ${row.name}`.toLowerCase().includes(find))];
      lists[name] = all.find((row) => row.id === pose[name]);
      view.tables[`${name}_list`].show(rows, rows.find((row) => row.id === pose[name]));
    }
    view.card("items", {
      title: lists.hand?.name ?? "Empty hands",
      from: lists.effect?.name ?? "No effect",
      status: "Pictures only, nothing changes in the room",
      tone: INK.soft,
      buttons: pose.hand || pose.effect ? [["Clear", () => Object.assign(pose, { hand: 0, effect: 0 })]] : [],
    });
  },
};

const stickers = {
  xml: (w, h) =>
    about(0, 0, w, "sheet", "none") +
    line(0, TOP + 4, 70, "sheet_caption", { ink: INK.text }) + menu(76, TOP, 160, "sheets") +
    well(0, TOP + 32, w, h - TOP - 32, "sheet_well", picture(6, 6, w - 12, h - TOP - 44, "sheet_picture")),
  setUp(view) {
    view.setText("sheet_caption", "Sheet of");
    view.menu("sheets", SHEETS, pose.ref("sheet"));
  },
  draw(view) {
    const wanted = poseNow();
    const kind = pose.sheet;
    if (wanted.figure) refresh("sheet", keyOf(kind, wanted), () => renderSheet(kind, wanted));
    const { result, error, version: drawn } = state.sheet ?? {};
    const large = result && enlarge(result, pose.size);
    cardOf(view, "sheet", { ready: result, error, size: large && `${large.width} x ${large.height} pixels` }, `${person()?.name ?? "No avatar"}, ${SHEETS.find(([id]) => id === kind)[1].toLowerCase()}`,
      large ? [["Copy", () => copy(large)], ...(SAVES ? [["Save PNG", () => savePng(large, "stickers")]] : [])] : []);
    showPicture(view, "sheet_picture", result, `${drawn}`);
  },
};

const view = new View({
  id: "avatar_studio",
  title: "Avatar studio",
  sections: [["pose", "Pose"], ["items", "Items"], ["stickers", "Stickers"]],
  pages: { pose: poses, items, stickers },
  head: () => ["Avatar studio", person()?.name ?? ""],
  watch: [ext.game, pose, chosen, state],
  command: ":avatar",
});
ext.setInterval(() => {
  if (!view.isOpen || view.state.page !== "pose" || !(state.avatar?.result?.frames.length > 1)) return;
  frame++;
  animate(view);
}, FRAME);
ext.parts.view = view;
