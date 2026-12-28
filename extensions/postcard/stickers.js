const ext = oc.extension();
const { renderAvatar, newCanvas, boxOf, WIDTH, HEIGHT } = ext.parts;

const MOST = 40;
const POSES = [
  ["stand", "Standing", {}],
  ["wave", "Waving", { action: "wave" }],
  ["dance", "Dancing", { dance: 1 }],
  ["sit", "Sitting", { posture: "sit" }],
  ["laugh", "Laughing", { action: "laugh" }],
  ["kiss", "Blowing a kiss", { action: "blow" }],
];
const SOURCES = [["people", "People here"], ["room", "Furni here"], ["all", "All furni"]];

const people = () => {
  const { me, room } = ext.game;
  const others = (room?.users ?? []).filter((user) => user.kind === "user" && user.id !== me?.id);
  return [me, ...others].filter((user) => user?.figure).map((user) => ({ key: `u${user.id}`, name: user.name, figure: user.figure, gender: user.gender }));
};

const data = (typeId, wall) => (wall ? ext.game.engine.sessionDataManager.getWallItemData(typeId) : ext.game.engine.sessionDataManager.getFloorItemData(typeId));
const furniRow = (typeId, wall, name) => ({ key: `${wall ? "w" : "f"}${typeId}`, name, typeId, wall });
function furniHere() {
  const found = new Map();
  for (const [list, wall] of [[ext.game.room?.furni, false], [ext.game.room?.wallItems, true]])
    for (const item of list ?? []) {
      const known = data(item.typeId, wall);
      if (known && !found.has(`${wall}${item.typeId}`)) found.set(`${wall}${item.typeId}`, furniRow(item.typeId, wall, known.localizedName || item.name));
    }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
let every = null;
function allFurni() {
  if (every?.length) return every;
  const manager = ext.game.engine?.sessionDataManager;
  every = [[manager?.getAllFloorItemDatas?.(), false], [manager?.getAllWallItemDatas?.(), true]]
    .flatMap(([list, wall]) => (list ?? []).filter((item) => item.localizedName && !/_.* name$/.test(item.localizedName)).map((item) => furniRow(item.id, wall, item.localizedName)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return every;
}
// What can be picked: at most 100 rows of one source, those with the words that are searched for.
function choicesOf(source, find) {
  const list = source === "people" ? people() : source === "room" ? furniHere() : allFurni();
  const wanted = find.trim().toLowerCase();
  return (wanted ? list.filter((row) => row.name.toLowerCase().includes(wanted)) : list).slice(0, 100);
}

const copyOf = (source) => {
  const canvas = newCanvas(source.width, source.height);
  canvas.getContext("2d").drawImage(source, 0, 0);
  return canvas;
};
// The client draws furni itself, now or when its files are there.
function furniPicture({ typeId, wall }) {
  const { engine } = ext.game;
  return new Promise((done, failed) => {
    const late = ext.setTimeout(() => failed(new Error("That furni did not load")), 15_000);
    const keep = (picture) => {
      if (!picture?.width) return false;
      late();
      done(copyOf(picture.getSyncedSurfaceCanvas()));
      return true;
    };
    const listener = { disposed: false, imageReady: (id, picture) => keep(picture?.data ?? picture), imageFailed: () => failed(new Error("That furni has no picture")) };
    const turned = new (oc.class("Vector3d"))(90);
    const result = wall ? engine.getWallItemImage(typeId, turned, 64, listener, 0, null) : engine.getFurnitureImage(typeId, turned, 64, listener);
    // With an id the furni is still loading, and what came is a box in its place.
    if (!(result?.id > 0) && !keep(result?.data)) listener.imageFailed();
  });
}
async function pictureOf(row, pose) {
  if (row.typeId !== undefined) return furniPicture(row);
  const [, , more] = POSES.find(([id]) => id === pose) ?? POSES[0];
  const { frames } = await renderAvatar({ figure: row.figure, gender: row.gender, direction: 2, ...more });
  return frames[0];
}

// Keeps the middle of a sticker on the card.
const within = (x, y) => ({ x: Math.max(0, Math.min(WIDTH, x)), y: Math.max(0, Math.min(HEIGHT, y)) });
// A new one goes near the bottom, a step aside from the one before.
function stickerOf(canvas, name, count) {
  const size = canvas.height > 60 ? 2 : 3;
  return { canvas, name, size, flip: false, ...within(150 + (count % 6) * 120, HEIGHT - 60 - (canvas.height * size) / 2 - Math.floor(count / 6) * 90) };
}
const nextSize = (sticker) => {
  const size = sticker.size >= 5 ? 1 : sticker.size + 1;
  const box = boxOf({ ...sticker, size });
  return box.width > WIDTH || box.height > HEIGHT ? 1 : size;
};

ext.parts = { ...ext.parts, MOST, POSES, SOURCES, choicesOf, pictureOf, stickerOf, nextSize, within };
