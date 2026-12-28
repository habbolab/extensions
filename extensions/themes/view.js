const ext = oc.extension();
const { View, xml, PARTS, SWATCHES, PRESETS, parse, hex, state, theme } = ext.parts;
const { field, table, heading } = xml;
const { container, node, background } = ext.ui.xml;

const SWATCH = 24;
const LEFT = 88;

const swatch = (x, y, name, colour) =>
  node("region", { x, y, width: SWATCH, height: SWATCH, params: 17, style: 0, name, treshold: 0 }, background(0, 0, SWATCH, SWATCH, "ff6b6b66", "", background(1, 1, SWATCH - 2, SWATCH - 2, `ff${colour.slice(1)}`)));
const parts = (y, w) =>
  PARTS.map(([part, name], row) =>
    heading(2, y + row * 34 + 4, name) +
    SWATCHES[part].map((colour, at) => swatch(LEFT + at * (SWATCH + 4), y + row * 34, `${part}_${at}`, colour)).join("") +
    container(w - 90, y + row * 34, 90, 24, `${part}_box`, field(0, 0, 90, `hex_${part}`, "#rrggbb"))).join("");

// A colour of your own starts from what is worn now.
function paint(part, colour) {
  if (parse(colour) === null) return;
  const { title, button, body } = theme();
  state.own = { title, button, body, [part]: hex(parse(colour)) };
  state.chosen = "own";
}

const rows = () => [...PRESETS, ...(state.own ? [{ ...state.own, id: "own", name: "Your own" }] : [])];
// The fields show the theme, except the one being typed in.
const showFields = (view) => {
  const look = theme();
  for (const [part] of PARTS) if (!view.find(`hex_${part}`)?.focused) view.fill(`hex_${part}`, look[part]);
};

new View({
  id: "themes",
  title: "Themes",
  width: 500,
  height: 480,
  command: ":themes",
  watch: state,
  head: () => ["Themes", rows().find((each) => each.id === state.chosen)?.name ?? PRESETS[0].name],
  pages: {
    themes: {
      xml: (w, h) => table(0, 0, w, h - 108, "list") + parts(h - 98, w),
      setUp: (view) => {
        view.table("list", [["Theme", (item) => item.name, 1]], (item) => item.id || "hotel", (item) => (state.chosen = item.id));
        for (const [part] of PARTS) {
          SWATCHES[part].forEach((colour, at) => view.onClick(`${part}_${at}`, () => paint(part, colour)));
          view.typed(`hex_${part}`, (text) => text.replace("#", "").length === 6 && paint(part, text));
        }
      },
      draw: (view) => {
        const list = rows();
        view.tables.list.show(list, list.find((each) => each.id === state.chosen) ?? list[0]);
        showFields(view);
      },
    },
  },
});
