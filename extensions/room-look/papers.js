const ext = oc.extension();
const { here } = ext.parts;

const KINDS = {
  wallpaper: { rasterizer: "wallRasterizer", name: "Wallpaper" },
  floor: { rasterizer: "floorRasterizer", name: "Floor" },
  landscape: { rasterizer: "landscapeRasterizer", name: "Landscape" },
};
const THUMB = 80;
const SCALE = 64;

const roomLook = () => (here() ? ext.game.engine?.getObjectRoom(here())?.getVisualization() ?? null : null);
const rasterizerOf = (kind) => roomLook()?._roomVisualizationData?.[KINDS[kind].rasterizer] ?? null;
// The real paper of the room, whatever is shown.
const paperOfRoom = (kind) => ext.game.engine?.getObjectRoom(here())?.getModel()?.getString(`room_${kind === "wallpaper" ? "wall" : kind}_type`) ?? "";

const lists = {};
function papersOf(kind) {
  const found = lists[kind] ?? rasterizerOf(kind)?._planes.getKeys().filter((id) => /^\d/.test(id) && id !== "99999") ?? [];
  if (found.length) lists[kind] = found;
  return found;
}
function nameOfPaper(kind, id) {
  const name = ext.game.engine?.sessionDataManager?.getProductData(`${kind}_single_${id}`)?.name;
  return kind === "landscape" && name && !name.includes("_") ? name : id;
}

const pictures = new Map();
const tones = new Map();
function drawPaper(kind, id) {
  const key = `${kind} ${id}`;
  if (pictures.has(key)) return pictures.get(key);
  const Vector3d = oc.class("Vector3d");
  const geometry = ext.game.engine?.getRoomGeometry(here());
  const rasterizer = rasterizerOf(kind);
  if (!geometry || !rasterizer) return null;
  const normal = geometry.getCoordinatePosition(kind === "floor" ? new Vector3d(0, 0, -1) : new Vector3d(0, 1, 0));
  const drawn = rasterizer.render(null, id, THUMB, THUMB, SCALE, normal, true, 0, 0, THUMB, THUMB, 0)?.texture;
  const bitmap = drawn ? oc.class("BitmapData").fromTexture(drawn) : null;
  drawn?.destroy(true);
  pictures.set(key, bitmap);
  return bitmap;
}
// The colour a paper has from far away.
function toneOf(kind, id) {
  const key = `${kind} ${id}`;
  if (tones.has(key)) return tones.get(key);
  const bitmap = drawPaper(kind, id);
  if (!bitmap) return null;
  const sum = [0, 0, 0];
  let count = 0;
  for (let x = 1; x < bitmap.width; x += 3) {
    for (let y = 1; y < bitmap.height; y += 3, count++) [16, 8, 0].forEach((shift, at) => (sum[at] += (bitmap.getPixel(x, y) >> shift) & 255));
  }
  const tone = (Math.round(sum[0] / count) << 16) | (Math.round(sum[1] / count) << 8) | Math.round(sum[2] / count);
  tones.set(key, tone);
  return tone;
}

ext.own(() => pictures.forEach((bitmap) => bitmap?.dispose()));

ext.parts = { ...ext.parts, PAPERS: KINDS, roomLook, papersOf, paperOfRoom, nameOfPaper, drawPaper, toneOf };
