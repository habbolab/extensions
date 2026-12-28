const ext = oc.extension();
const { View, xml, PALETTES, STRENGTHS, EFFECTS, BALL, SOURCES, kept, now, start, stop, tapped, portrait, roomId, onVisit } = ext.parts;
const { about, heading, menu, checkbox, CARD } = xml;

const picture = ext.state({ address: "" });
let asked = false;
// The mirror ball on the card, as the client draws it.
function ballPicture() {
  const data = !asked && ext.game.engine?.sessionDataManager?.getFloorItemDataByName(BALL, 0);
  if (data) {
    asked = true;
    portrait(data.id, (address) => (picture.address = address));
  }
  return picture.address;
}

const toggle = () => (now.on ? stop() : start());
const tap = () => {
  tapped.tap(performance.now());
  if (kept.source !== "tap" && kept.source !== "auto") kept.source = "tap";
  view.render();
};
const ref = (key) => ({ get: () => kept[key], set: (value) => (kept[key] = value) });

const pages = {
  disco: {
    xml(w, h) {
      const third = Math.floor((w - 16) / 3);
      const top = CARD + 8;
      return (
        about(0, 0, w, "disco") +
        heading(2, top, "Music") + menu(0, top + 20, third, "source") +
        heading(third + 10, top, "Colours") + menu(third + 8, top + 20, third, "palette") +
        heading((third + 8) * 2 + 2, top, "Strength") + menu((third + 8) * 2, top + 20, third, "strength") +
        EFFECTS.map(([id, name], n) => checkbox(2 + (n % 2) * (w / 2), top + 54 + Math.floor(n / 2) * 24, w / 2 - 8, id, name)).join("")
      );
    },
    setUp(view) {
      view.menu("source", SOURCES, ref("source"));
      view.menu("palette", PALETTES.map(([id, name]) => [id, name]), ref("palette"));
      view.menu("strength", STRENGTHS, ref("strength"));
      for (const [id] of EFFECTS) view.box(id, ref(id));
    },
    draw(view) {
      view.card("disco", {
        picture: ballPicture(),
        title: now.on ? "Disco on" : "Disco off",
        from: `Tapped tempo ${tapped.bpm}`,
        status: !roomId() ? "No room" : now.from,
        tone: now.from === "No music" ? xml.INK.amber : xml.INK.green,
        buttons: [roomId() || now.on ? [now.on ? "Stop" : "Start", toggle] : null, ["Tap", tap]],
      });
    },
  },
};

const view = new View({
  id: "disco",
  title: "Disco",
  width: 520,
  height: 380,
  command: ":disco",
  pages,
  head: () => ["Disco", now.on ? now.from : "Off"],
  watch: [ext.game, kept, now, picture, { watch: onVisit }],
});
ext.parts.view = view;
