const ext = oc.extension();
const { xml, View, options, usual, count } = ext.parts;
const { about, heading, menu, checkbox, CARD, INK } = xml;

const SIZES = [[1, "As usual"], [1.25, "A bit larger"], [1.5, "Large"], [1.75, "Larger"], [2, "Largest"]];
const KINDS = [["", "Off"], ["deutan", "Green weak"], ["protan", "Red weak"], ["tritan", "Blue weak"]];
const TOP = CARD + 14;

const page = {
  xml: (w) => {
    const half = Math.floor((w - 8) / 2);
    return about(0, 0, w, "me", "none") +
      heading(2, TOP, "Chat size") + menu(0, TOP + 18, half, "size") +
      heading(half + 10, TOP, "Colour-blind aid") + menu(half + 8, TOP + 18, half, "colours") +
      checkbox(0, TOP + 58, half, "contrast", "High contrast chat") +
      checkbox(half + 8, TOP + 58, half, "still", "Reduced motion");
  },
  setUp(view) {
    view.menu("size", SIZES, options.ref("size"));
    view.menu("colours", KINDS, options.ref("colours"));
    view.box("contrast", options.ref("contrast"));
    view.box("still", options.ref("still"));
  },
  draw(view) {
    const on = count();
    view.card("me", {
      title: "Easier to read",
      from: "Only on your screen",
      status: on ? `${on} on` : "Everything off",
      tone: on ? INK.green : INK.grey,
      buttons: on ? [["All off", usual]] : [],
    });
  },
};

const view = new View({
  id: "readable",
  title: "Readable",
  width: 480,
  height: 390,
  command: ":readable",
  watch: options,
  pages: { page },
  head: () => ["Readable", count() ? `${count()} on` : "Off"],
});
ext.parts = { ...ext.parts, view };
