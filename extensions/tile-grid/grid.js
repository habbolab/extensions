const ext = oc.extension();

// The floor of the room as the client has it. The plan of the walls knows the floor under furni, the map for stacking
// knows which tiles there are and how high the door is.
function floorNow() {
  const engine = ext.game.engine;
  const id = engine?.activeRoomId;
  const plan = engine?.getLegacyGeometry(id);
  const stack = engine?.getFurniStackingHeightMap(id);
  if (!plan || !stack) return null;
  const heightAt = (x, y) => (stack.validateLocation(x, y, 1, 1, 0, 0, 0, 0, true) ? Math.min(plan.getTileHeight(x, y), stack.getTileHeight(x, y)) : null);
  const tiles = [];
  for (let y = 0; y < stack.height; y++)
    for (let x = 0; x < stack.width; x++) {
      const z = heightAt(x, y);
      if (z !== null) tiles.push({ x, y, z });
    }
  const tileAt = (x, y) => {
    const z = heightAt(x, y);
    return z === null ? null : { x, y, z, top: Math.max(z, stack.getTileHeight(x, y)) };
  };
  return { tiles, tileAt };
}

const height = (z) => String(Math.round(z * 100) / 100);

// Digits of 3 by 5 pixels, a row in each number, so they stay sharp when the room is zoomed.
const GLYPHS = { 0: "75557", 1: "26227", 2: "71747", 3: "71717", 4: "55711", 5: "74717", 6: "74757", 7: "71111", 8: "75757", 9: "75717", ",": "00024", ".": "00002", "-": "00700" };
const RUNS = [[], [[2, 1]], [[1, 1]], [[1, 2]], [[0, 1]], [[0, 1], [2, 1]], [[0, 2]], [[0, 3]]];
// The pixels of a text that is centred on x, as rectangles.
function textRects(text, x, y) {
  const left = x - Math.floor((text.length * 4 - 1) / 2);
  return [...text].flatMap((letter, at) => [...GLYPHS[letter]].flatMap((bits, row) => RUNS[bits].map(([from, width]) => [left + at * 4 + from, y + row, width, 1])));
}

// A raised floor hides the tile behind it, which is at the same place on the screen.
const inSight = (pen, tiles) => [...new Map([...tiles].sort((a, b) => a.x + a.y - b.x - b.y).map((tile) => [String(pen.point(tile.x, tile.y, tile.z)), tile])).values()];

function drawGrid(pen, all, { lines, coords, heights }) {
  const tiles = inSight(pen, all);
  if (lines) {
    const shapes = tiles.map(({ x, y, z }) => pen.tile(x, y, z));
    pen.stroke(shapes.map((shape) => shape.map((value, at) => value + (at % 2))), { width: 1, color: 0x000000, alpha: 0.45 });
    pen.stroke(shapes, { width: 1, color: 0xffffff, alpha: 0.4 });
  }
  // Too small to read when the room is zoomed out.
  if (pen.zoom < 1 || (!coords && !heights)) return;
  const rects = tiles.flatMap(({ x, y, z }) => {
    const [px, py] = pen.point(x, y, z);
    const both = coords && heights;
    return [...(coords ? textRects(`${x},${y}`, px, py - (both ? 6 : 2)) : []), ...(heights ? textRects(height(z), px, py + (both ? 1 : -2)) : [])];
  });
  pen.rects(rects.map(([x, y, w, h]) => [x + 1, y + 1, w, h]), { color: 0x000000, alpha: 0.8 });
  pen.rects(rects, { color: 0xffffff });
}

function drawMark(pen, tile) {
  if (!tile) return;
  const shape = pen.tile(tile.x, tile.y, tile.z);
  pen.fill([shape], { color: 0xffe45c, alpha: 0.3 });
  pen.stroke([shape], { width: 4, color: 0x000000, alpha: 0.6 });
  pen.stroke([shape], { width: 2, color: 0xffe45c });
}

ext.parts = { ...ext.parts, floorNow, height, textRects, drawGrid, drawMark };
