const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, KINDS, boards, scoreBoards, CSV, json, whereOf } = ext.parts;
const { field, action } = xml;

const LIST = 170;
// The launcher has no place to save a file to.
const SAVES = !globalThis.openclientLaunch;
const FORMATS = [["csv", "CSV, this list"], ["json", "JSON, all of it"]];
const TITLES = { furni: "Furni", users: "Users", scores: "Scores" };

const state = ext.state({ furniFind: "", usersFind: "", furniKind: "", usersKind: "", board: "", furni: 0, users: 0 });
const saved = ext.state({ format: "csv" }, { persist: true });

const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const board = () => {
  const all = scoreBoards();
  return all.find(({ key }) => key === state.board) ?? all[0];
};
const has = (text, ...values) => values.some((value) => String(value ?? "").toLowerCase().includes(text));
const lists = {
  furni: () => {
    const { room } = ext.game;
    const all = !room ? [] : [...(state.furniKind === "wall" ? [] : room.furni), ...(state.furniKind === "floor" ? [] : room.wallItems)];
    return all.filter((item) => has(state.furniFind, item.name, item.className, item.owner, item.id));
  },
  users: () => (ext.game.room?.users ?? []).filter((user) => (!state.usersKind || user.kind === state.usersKind) && has(state.usersFind, user.name, user.motto, user.id)),
  scores: () => board()?.rows ?? [],
};

const written = (page) => (saved.format === "json" ? json() : CSV[page](lists[page](), board()));
async function copy(page) {
  await navigator.clipboard.writeText(written(page));
  ext.ui.toast(saved.format === "json" ? "Copied the room" : `Copied ${many(lists[page]().length, "line")}`);
}
function save(page) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([written(page)], { type: "text/plain" }));
  link.download = `${roomName().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "room"}-${saved.format === "json" ? "all" : page}.${saved.format}`;
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
const buttons = (page) => (roomId() && (saved.format === "json" || lists[page]().length) ? [[saved.format === "json" ? "Copy as JSON" : "Copy as CSV", () => copy(page)], ...(SAVES ? [["Save", () => save(page)]] : [])] : []);

// Pictures of furni come from the client, some of them a moment later.
const pictures = new Map();
const pictureOf = (item) => {
  const key = `${item.wall} ${item.typeId}`;
  if (!pictures.has(key)) {
    pictures.set(key, null);
    const { engine } = ext.game;
    const listener = { imageReady: (id, bitmap) => bitmap && (pictures.set(key, bitmap), view.render()), imageFailed: () => {} };
    const turned = new (oc.class("Vector3d"))(item.wall ? 180 : 90, 0, 0);
    const image = item.wall ? engine.getWallItemImage(item.typeId, turned, 64, listener, 0, String(item.state ?? "")) : engine.getFurnitureImage(item.typeId, turned, 64, listener);
    if (image?.data && !pictures.get(key)) pictures.set(key, image.data);
  }
  return pictures.get(key);
};
const painted = new WeakMap();
const paint = (name, item) => {
  const bitmap = item && pictureOf(item);
  const frame = view.find(name);
  frame.visible = Boolean(bitmap);
  // The client throws a picture away when another takes its place, and this one is kept for later.
  if (bitmap && painted.get(frame) !== bitmap) frame.bitmap = bitmap.clone();
  if (bitmap) painted.set(frame, bitmap);
};

const listPage = (page, kind, tools, columns, keyOf, setUp, draw) => ({
  xml: (w, h) => xml.about(0, 0, w, page, kind) + tools(w) + xml.menu(w - 132, 138, 132, `${page}_format`) + xml.table(0, LIST, w, h - LIST, page),
  setUp(view) {
    view.menu(`${page}_format`, FORMATS, saved.ref("format"));
    view.table(page, columns, keyOf, page === "scores" ? null : (row) => (state[page] = keyOf(row)));
    setUp(view);
  },
  draw(view) {
    const rows = lists[page]();
    const chosen = rows.find((row) => keyOf(row) === state[page]) ?? rows[0];
    draw(view, chosen);
    view.tables[page].show(rows, page === "scores" ? null : chosen);
  },
});
const searchRow = (page) => (w) => field(0, 138, w - 280, `${page}_find`, "Search") + xml.menu(w - 272, 138, 132, `${page}_kind`);
const search = (page, kinds) => (view) => {
  view.fill(`${page}_find`, state[`${page}Find`]);
  view.typed(`${page}_find`, (text) => (state[`${page}Find`] = text.toLowerCase()));
  view.menu(`${page}_kind`, kinds, state.ref(`${page}Kind`));
};
const none = (what) => ({ title: roomId() ? what : "No room", from: roomId() ? roomName() : "" });
const spot = (item) => [item.x, item.y, item.z].map(whereOf).join(", ");

const pages = {
  furni: listPage("furni", "picture", searchRow("furni"), [
    ["Name", (item) => item.name || item.className, 0.42],
    ["Where", (item) => (item.wall ? "Wall" : `${whereOf(item.x)}, ${whereOf(item.y)}`), 0.16],
    ["Owner", (item) => item.owner, 0.22],
    ["Id", (item) => item.id, 0.2],
  ], (item) => item.id, search("furni", [["", "All furni"], ["floor", "On the floor"], ["wall", "On the walls"]]), (view, item) => {
    view.card("furni", item ? { title: item.name || item.className, from: item.className, status: item.wall ? "On the wall" : `At ${spot(item)}`, counts: item.owner && `Of ${item.owner}`, line: `State ${item.state ?? "-"}, id ${item.id}`, buttons: buttons("furni") } : { ...none("No furni"), buttons: buttons("furni") });
    paint("furni_picture", item);
  }),
  users: listPage("users", "avatar", searchRow("users"), [
    ["Name", (user) => user.name, 0.28],
    ["Kind", (user) => KINDS[user.kind], 0.12],
    ["Where", (user) => `${whereOf(user.x)}, ${whereOf(user.y)}`, 0.16],
    ["Motto", (user) => user.motto, 0.44],
  ], (user) => user.index, search("users", [["", "Everybody"], ["user", "Users"], ["pet", "Pets"], ["bot", "Bots"]]), (view, user) => {
    view.card("users", user ? { figure: user.kind === "pet" ? "" : user.figure, title: user.name, from: user.motto, status: KINDS[user.kind], counts: `At ${spot(user)}`, line: [user.group, `id ${user.id}`].filter(Boolean).join(", "), buttons: buttons("users") } : { ...none("Nobody here"), buttons: buttons("users") });
  }),
  scores: listPage("scores", "picture", (w) => xml.menu(0, 138, w - 140, "board"), [
    ["Place", (row) => row.place, 0.12],
    ["Name", (row) => row.names.join(", "), 0.5],
    ["Score", (row) => row.shown, 0.18],
    ["Details", (row) => row.more, 0.2],
  ], (row) => row.place, (view) => {
    view.menu("board", () => {
      const all = scoreBoards();
      return all.length ? all.map(({ key, name, kind, at }) => [key, [name, at || kind].filter(Boolean).join(", ")]) : [["", "No score boards"]];
    }, { get: () => board()?.key ?? "", set: (key) => (state.board = key) });
  }, (view) => {
    const shown = board();
    const rows = shown?.rows ?? [];
    view.card("scores", shown ? { title: shown.name, from: shown.kind, status: many(shown.total, "entry", "entries"), tone: rows.length ? INK.green : INK.soft, counts: rows.length < shown.total ? `First ${rows.length} read` : "", line: shown.at && `At ${shown.at}`, buttons: buttons("scores") } : { ...none("No scores"), buttons: buttons("scores") });
    paint("scores_picture", shown?.item);
  }),
};

const summary = () => {
  const { room } = ext.game;
  return room ? `${many(room.furni.length, "furni", "furni")}, ${room.wallItems.length} on the walls, ${many(room.users.length, "user")}, pets and bots` : "";
};
const view = new View({
  id: "room_export",
  title: "Room export",
  sections: Object.entries(TITLES),
  pages,
  head: () => [roomId() ? roomName() : "Room export", summary()],
  watch: [ext.game, state, saved, boards, { watch: onVisit }],
  command: ":export",
});
ext.parts.view = view;
// The client takes a moment to add the furni of a big room, and scores change without a word.
ext.setInterval(() => view.render(), 1000);
