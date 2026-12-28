const ext = oc.extension();
const { overlay, visit, ROW } = ext.parts;

const COLOURS = { added: 0x2fbf4a, removed: 0xe0392b, moved: 0x2f8fe0, state: 0xf0a81c };
const chosen = ext.state({ at: -1 });

const dataOf = (row) => {
  const data = ext.game.engine?.sessionDataManager;
  return row[ROW.WALL] ? data?.getWallItemData(row[ROW.TYPE]) : data?.getFloorItemData(row[ROW.TYPE]);
};
// The outline of where a furni is or was.
function shapeOf(pen, row) {
  const [x, y, z] = [row[ROW.X], row[ROW.Y], row[ROW.Z]];
  if (row[ROW.WALL]) {
    const [px, py] = pen.point(x, y, z);
    const size = 9 * pen.zoom;
    return [px - size, py, px, py - size, px + size, py, px, py + size];
  }
  const data = dataOf(row);
  const [w, h] = [data?.tileSizeX || 1, data?.tileSizeY || 1];
  return row[ROW.DIR] % 4 === 2 ? pen.tile(x, y, z, h, w) : pen.tile(x, y, z, w, h);
}

// Nothing is pointed out while a game runs.
const allowed = () => visit.id === ext.game.room?.id && !ext.game.engine.getActiveRoomIsPlayingGame();
const layer = overlay({
  marks: (pen) => {
    if (!allowed()) return;
    visit.changes.forEach(({ kind, now, was }, at) => {
      const colour = COLOURS[kind];
      const shape = shapeOf(pen, now ?? was);
      pen.fill([shape], { color: colour, alpha: at === chosen.at ? 0.55 : 0.22 });
      pen.stroke([shape], { color: colour, width: at === chosen.at ? 3 : 2 });
      if (kind !== "moved") return;
      // Where it was, and the way it went.
      const before = shapeOf(pen, was);
      pen.stroke([before], { color: colour, width: 1, alpha: 0.8 });
      const middle = (points) => [0, 1].map((part) => points.filter((_, index) => index % 2 === part).reduce((sum, value) => sum + value, 0) / (points.length / 2));
      const [[fx, fy], [tx, ty]] = [middle(before), middle(shape)];
      // A thin four corners, as the canvas draws no open line of two points.
      const [dx, dy] = [fy - ty, tx - fx];
      const half = (at === chosen.at ? 3 : 2) / 2 / (Math.hypot(dx, dy) || 1);
      pen.fill([[fx + dx * half, fy + dy * half, tx + dx * half, ty + dy * half, tx - dx * half, ty - dy * half, fx - dx * half, fy - dy * half]], { color: colour, alpha: 0.9 });
    });
  },
});
chosen.watch(() => layer.redraw());
visit.watch(() => layer.redraw());
const showMarks = (on) => {
  layer.show(on);
  layer.redraw();
};

ext.parts = { ...ext.parts, chosen, showMarks, dataOf };
