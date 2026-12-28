const ext = oc.extension();
const { tour, begin, show, end, onVisit } = ext.parts;

// The small window you walk a tour with.
const walker = ext.ui.window({ id: "tour_walk", title: "Tour", width: 320, x: 10, y: 60, watch: tour, onClose: () => end() }, (ui) => [
  ui.title(() => (tour.spots.length ? `${tour.at + 1} of ${tour.spots.length}` : "")),
  ui.text(() => tour.spots[tour.at]?.text || ""),
  ui.row(
    ui.button("Back", () => show(tour.at - 1), { disabled: () => tour.at === 0 }),
    ui.button("Next", () => show(tour.at + 1), { kind: "green", disabled: () => tour.at >= tour.spots.length - 1 }),
    ui.button("Stop", () => stop(), { kind: "red" }),
  ),
]);

function walk(spots) {
  if (!begin(spots)) return false;
  walker.open();
  return true;
}
function stop() {
  end();
  walker.close();
}
onVisit((named) => !named && walker.close());

ext.parts = { ...ext.parts, walk, stopWalk: stop };
