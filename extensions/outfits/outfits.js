const ext = oc.extension();
const state = ext.state({ outfits: [], picked: -1, name: "" }, { persist: "outfits" });
state.outfits = (Array.isArray(state.outfits) ? state.outfits : []).filter((outfit) => typeof outfit?.figure == "string" && outfit.figure);

const current = () => state.outfits[state.picked] ?? null;

const view = ext.ui.window({ title: "Outfits", width: 400, watch: state, onOpen: () => (state.picked = -1) }, (ui) => [
  ui.row(
    ui.card([
      ui.card(ui.avatar(() => current()?.figure ?? ext.game.me?.figure ?? "", { height: 110 }), { padding: 24, edge: "0xffffffff" }),
      ui.text(() => current()?.name ?? "Your look now", { bold: true, align: "center" }),
    ], { width: 132 }),
    ui.table({
      height: 196,
      columns: [["name", "Outfit", 1]],
      rows: () => state.outfits,
      key: (outfit, index) => `${index}:${outfit.name}`,
      onSelect: (outfit) => (state.picked = state.outfits.indexOf(outfit)),
    }),
  ),
  ui.row(
    ui.button("Remove", () => {
      if (!current()) return;
      state.outfits = state.outfits.filter((_, index) => index !== state.picked);
      state.picked = -1;
    }, { red: true }),
    ui.button("Wear", () => {
      const outfit = current();
      if (outfit) ext.packets.send("UpdateFigureData", outfit.figure, outfit.gender);
    }),
  ),
  ui.section(
    "Save what you wear now",
    ui.row(
      ui.input(null, state.ref("name")),
      ui.button("Save", () => {
        const me = ext.game.me;
        if (!me) return;
        state.outfits = [...state.outfits, { name: state.name.trim() || `Outfit ${state.outfits.length + 1}`, figure: me.figure, gender: me.gender }];
        state.name = "";
      }),
    ),
  ),
]);

ext.ui.command(":outfits", () => view.open());
ext.ui.menu("Outfits", () => view.open());
