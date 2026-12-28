const ext = oc.extension();
const { overlay, floorNow, height, drawGrid, drawMark } = ext.parts;

const options = ext.state({ lines: true, coords: true, heights: true }, { persist: true });
const hover = ext.state({ at: "" });
let pointed = null;
const tile = () => (pointed ? (floorNow()?.tileAt(...pointed) ?? null) : null);
const layer = overlay({
  grid: (pen) => drawGrid(pen, floorNow()?.tiles ?? [], options),
  mark: (pen) => drawMark(pen, tile()),
});

function point(location) {
  const next = location ? [Math.round(location.x), Math.round(location.y)] : null;
  if (String(next) === String(pointed)) return;
  pointed = next;
  const under = tile();
  const above = under && under.top > under.z ? `, top ${height(under.top)}` : "";
  hover.at = under ? `Tile ${under.x}, ${under.y}, height ${height(under.z)}${above}` : "";
  layer.redraw("mark");
}

// Everything that watches the room is only there while the window is open.
let stops = [];
function start() {
  if (stops.length) return;
  const moved = ext.guard(point, "marking a tile");
  stops = [
    ext.wrap("RoomTileCursorLogic", "processUpdateMessage", function (next, message) {
      next(message);
      if (message) moved(message.visible && this.object ? this.object.getLocation() : null);
    }),
    // Another room, or another floor. The client's own tap does not see this message, its listeners do.
    ext.own(oc.onMessage("FloorHeightMap", ext.guard(() => {
      point(null);
      layer.redraw();
    }, "a new floor"))),
  ];
  layer.show(true);
}
function end() {
  stops.forEach((stop) => stop());
  stops = [];
  point(null);
  layer.show(false);
}
options.watch(() => layer.redraw("grid"));

ext.ui.window({ id: "tile_grid", title: "Tile grid", width: 240, watch: [options, hover], command: ":grid", menu: true, onOpen: start, onClose: end }, (ui) => [
  ui.toggle("Grid lines", options.ref("lines")),
  ui.toggle("Coordinates", options.ref("coords")),
  ui.toggle("Heights", options.ref("heights")),
  ui.separator(),
  ui.text(() => hover.at || "No tile", { bold: true }),
]);
