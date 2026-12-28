const ext = oc.extension();
const { View, work, stop, room, roomName, rights, asking, cancelTile, journal, watchRoom, options, state, changed, pages, count } = ext.parts;

const SECTIONS = [["move", "Move"], ["stack", "Stack"], ["pickup", "Pick up"], ["heights", "Heights"], ["floor", "Floor"]];
const view = new View({
  id: "build_tools",
  title: "Build tools",
  sections: SECTIONS,
  pages,
  head: (page) => [SECTIONS.find(([id]) => id === page)[1], room.id ? `${roomName()}, ${count(room.floor.size)} furni` : ""],
  foot: () => (room.id ? [roomName(), rights() ? "You can build here" : "You can only look"] : ["No room", ""]),
  watch: [work, options, state, asking, journal, ext.game],
  command: ":build",
});
watchRoom(() => {
  changed();
  view.render();
});
// The window makes way while a tile is picked in the room.
asking.watch(() => {
  if (asking.text) ext.ui.toast(`${asking.text}. Escape stops.`);
  if (view.win?.element) view.win.element.visible = !asking.text && !asking.busy;
});
ext.listen(window, "keydown", (event) => {
  if (event.key !== "Escape") return;
  if (asking.text) cancelTile();
  // Tile after tile keeps the window away, so there is no Stop button while it moves.
  else if (asking.busy) stop();
});
