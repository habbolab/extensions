const ext = oc.extension();
const { store, titleOf, furni } = ext.parts;

const FLAT = "4";
// Blocks of one tile that can have a colour. The first is as thin as a floor in its last state.
const BLOCKS = [["bc_block_1_recolorable", FLAT], ["bc_tile_recolorable", ""], ["bc_block_wool_recolorable", ""], ["bc_block_glass_recolorable", ""], ["bc_block_marble_recolorable", ""]];
const LARGEST = 62;
const SEEN = 128;
const TALL = 1;

const paletteOf = (name) => oc.class("RecolorableFurniturePalette")?.getColors(ext.game.engine.catalog, name) ?? [];
const parts = (color) => [color >> 16, (color >> 8) & 255, color & 255];
// How different two colours look, which is not the same for red, green and blue.
const apart = ([r, g, b], [r2, g2, b2]) => {
  const red = (r + r2) / 2;
  return (2 + red / 256) * (r - r2) ** 2 + 4 * (g - g2) ** 2 + (2 + (255 - red) / 256) * (b - b2) ** 2;
};
const closest = (color, palette) => palette.reduce((best, each) => (apart(color, parts(each)) < apart(color, parts(best)) ? each : best), palette[0]);

// The picture as rows of colours of the palette. A tile that is mostly see-through stays empty.
const mosaic = ({ width, height, data }, palette) =>
  Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    const at = (y * width + x) * 4;
    return data[at + 3] < SEEN ? null : closest([...data.slice(at, at + 3)], palette);
  }));
const heightFor = (width, { naturalWidth, naturalHeight }) => Math.max(1, Math.round((width * naturalHeight) / naturalWidth));
// The width that fits for a picture: neither side can be more than a room.
const widest = ({ naturalWidth, naturalHeight }) => Math.max(1, Math.min(LARGEST, Math.floor((LARGEST * naturalWidth) / naturalHeight)));
// Smaller by halves, or most of the picture would not count.
function shrink(image, width, height) {
  let from = image;
  let [w, h] = [image.naturalWidth, image.naturalHeight];
  const draw = (w2, h2) => {
    const paper = Object.assign(document.createElement("canvas"), { width: w2, height: h2 });
    const pen = paper.getContext("2d");
    pen.imageSmoothingQuality = "high";
    pen.drawImage(from, 0, 0, w, h, 0, 0, w2, h2);
    [from, w, h] = [paper, w2, h2];
    return pen;
  };
  while (w > width * 2 || h > height * 2) draw(Math.max(width, Math.ceil(w / 2)), Math.max(height, Math.ceil(h / 2)));
  return draw(width, height).getImageData(0, 0, width, height);
}
const readImage = async (file) => {
  const image = new Image();
  try {
    image.src = await new Promise((done, failed) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.onerror = () => failed(reader.error);
      reader.readAsDataURL(file);
    });
    await image.decode();
  } catch {
    throw new Error(`${file.name} is not a picture`);
  }
  return image;
};

// A section like any other. Flat it lies on the floor, else it is a wall that faces left or right.
function sectionOf(tiles, { title, block, way }) {
  const [wide, high] = [tiles[0].length, tiles.length];
  const flat = way === "flat";
  const state = flat ? (BLOCKS.find(([name]) => name === block)?.[1] ?? "") : "";
  const floor = tiles.flatMap((row, y) => row.flatMap((color, x) => {
    if (color === null) return [];
    const [r, g, b] = parts(color);
    const spot = flat ? { x, y, z: 0 } : { x: way === "left" ? x : 0, y: way === "left" ? 0 : wide - 1 - x, z: (high - 1 - y) * TALL };
    return [{ name: block, ...spot, dir: 0, state: state || "0", map: { r, g, b } }];
  }));
  floor.forEach((item, at) => (item.id = at + 1));
  const area = { x: 0, y: 0, w: flat || way === "left" ? wide : 1, h: flat ? high : way === "left" ? 1 : wide };
  return { id: store.newId(), part: true, title, hotel: "", room: 0, owner: "", at: Date.now(), map: "", door: null, look: {}, walls: null, floor, wall: [], bots: [], hides: {}, links: {}, colors: {}, labels: [], screens: [], area, size: [area.w, area.h], base: 0 };
}
// The tiles as they will be, as large as fits.
function preview(tiles, width, height) {
  const size = Math.max(1, Math.floor(Math.min((width - 6) / tiles[0].length, (height - 6) / tiles.length)));
  const paper = Object.assign(document.createElement("canvas"), { width, height });
  const pen = paper.getContext("2d");
  const [left, top] = [Math.floor((width - size * tiles[0].length) / 2), Math.floor((height - size * tiles.length) / 2)];
  tiles.forEach((row, y) => row.forEach((color, x) => {
    if (color === null) return;
    pen.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
    pen.fillRect(left + x * size, top + y * size, size, size);
  }));
  return paper.toDataURL("image/png");
}

const blocks = () => BLOCKS.map(([name]) => name).filter((name) => furni(name)?.bcOfferId > 0 && paletteOf(name).length);
const blockTitle = (name) => `${titleOf(name)}, ${paletteOf(name).length} colours`;

Object.assign(ext.parts, { picture: { readImage, widest, heightFor, shrink, mosaic, paletteOf, sectionOf, preview, blocks, blockTitle } });
