const ext = oc.extension();
const { room, rows, sizeOf, heightAt } = ext.parts;

const INKS = ["#d9822b", "#5aa3c4", "#5cb56a", "#c9c0b0", "#b0588f", "#e0c34a", "#8d7ac2", "#c96a5a"];
const MARGIN = 6;
const LARGEST = 40;

const inkOf = (name) => INKS[[...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % INKS.length];
const heightText = (z) => String(Math.round(z * 100) / 100);

// Where the floor lies on a sheet of width by height.
function fit(width, height) {
  const tiles = rows().flatMap((row, y) => [...row].flatMap((tile, x) => (tile === "x" ? [] : [[x, y]])));
  if (!tiles.length) return null;
  const [xs, ys] = [tiles.map(([x]) => x), tiles.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [across, down] = [Math.max(...xs) - left + 1, Math.max(...ys) - top + 1];
  const size = Math.max(3, Math.min(LARGEST, Math.floor(Math.min((width - MARGIN * 2) / across, (height - MARGIN * 2) / down))));
  const [ox, oy] = [Math.floor((width - across * size) / 2), Math.floor((height - down * size) / 2)];
  return {
    size,
    tiles,
    point: (x, y) => [ox + (x - left) * size, oy + (y - top) * size],
    tileAt: (px, py) => [Math.floor((px - ox) / size) + left, Math.floor((py - oy) / size) + top],
  };
}

//   picked  ids, ghosts where dragged furni would go, band the area being marked
function paint(pen, map, { picked, ghosts, band }) {
  const { size, tiles, point } = map;
  const rect = (x, y, w = 1, h = 1, gap = 0) => [point(x, y)[0] + gap, point(x, y)[1] + gap, w * size - gap * 2, h * size - gap * 2];
  const fill = (ink, spot) => {
    pen.fillStyle = ink;
    pen.fillRect(...spot);
  };
  for (const [x, y] of tiles) fill(`hsl(44 20% ${Math.max(62, 84 - heightAt(x, y) * 4)}%)`, rect(x, y, 1, 1, 0.5));
  if (room.door) fill("#8a8577", rect(room.door.x, room.door.y, 1, 1, Math.floor(size / 4)));
  const top = new Map();
  for (const item of [...room.floor.values()].sort((a, b) => a.z - b.z)) {
    const [w, h] = sizeOf(item.name, item.dir);
    const spot = rect(item.x, item.y, w, h, 1);
    fill(inkOf(item.name), spot);
    pen.strokeStyle = "rgba(0,0,0,.45)";
    pen.lineWidth = 1;
    pen.strokeRect(spot[0] + 0.5, spot[1] + 0.5, spot[2] - 1, spot[3] - 1);
    // A dark edge on the side it faces.
    const [sx, sy, sw, sh] = spot;
    const thick = Math.max(2, Math.floor(size / 8));
    const edge = { 0: [sx, sy, sw, thick], 2: [sx + sw - thick, sy, thick, sh], 4: [sx, sy + sh - thick, sw, thick], 6: [sx, sy, thick, sh] }[item.dir];
    if (edge) fill("rgba(0,0,0,.45)", edge);
    for (let at = 0; at < w * h; at++) top.set(`${item.x + (at % w)} ${item.y + Math.floor(at / w)}`, [item.x + (at % w), item.y + Math.floor(at / w), item.z]);
  }
  for (const item of picked) {
    const [w, h] = sizeOf(item.name, item.dir);
    const spot = rect(item.x, item.y, w, h, 1);
    for (const [ink, width] of [["#1f1f1f", 4], ["#ffffff", 2]]) {
      pen.strokeStyle = ink;
      pen.lineWidth = width;
      pen.strokeRect(...spot);
    }
  }
  if (size >= 15) {
    pen.font = `${Math.min(12, Math.floor(size * 0.42))}px Ubuntu, sans-serif`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillStyle = "#1f1f1f";
    for (const [x, y, z] of top.values()) if (z) pen.fillText(heightText(z), point(x, y)[0] + size / 2, point(x, y)[1] + size / 2, size - 2);
  }
  pen.lineWidth = 2;
  for (const ghost of ghosts) {
    const [w, h] = sizeOf(ghost.name, ghost.dir);
    fill("rgba(63,155,76,.45)", rect(ghost.x, ghost.y, w, h, 1));
    pen.strokeStyle = "#2b6e35";
    pen.strokeRect(...rect(ghost.x, ghost.y, w, h, 1));
  }
  if (band) {
    pen.strokeStyle = "#2f7396";
    pen.strokeRect(...rect(band.x, band.y, band.w, band.h));
  }
}

Object.assign(ext.parts, { fit, paint, heightText });
