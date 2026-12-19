const ext = oc.extension();
const state = ext.state({ outfits: [], picked: null, name: "" }, { persist: "outfits", keys: ["outfits"] });
state.outfits = (Array.isArray(state.outfits) ? state.outfits : []).filter((outfit) => typeof outfit?.figure == "string" && outfit.figure);

ext.ui.window({ title: "Outfits", width: 400, watch: [state, ext.game], command: ":outfits", menu: true, onOpen: () => (state.picked = null) }, (ui) => [
  ui.row(
    ui.card([
      ui.card(ui.avatar(() => state.picked?.figure ?? ext.game.me?.figure ?? "", { height: 110 }), { padding: 24, edge: "0xffffffff" }),
      ui.text(() => state.picked?.name ?? "Your look now", { bold: true, align: "center" }),
    ], { width: 132 }),
    ui.table({ height: 196, columns: [{ label: "Outfit", value: "name" }], rows: () => state.outfits, selected: state.ref("picked") }),
  ),
  ui.row(
    ui.button("Remove", () => {
      state.outfits = state.outfits.filter((outfit) => outfit !== state.picked);
      state.picked = null;
    }, { kind: "red", disabled: () => !state.picked }),
    ui.button("Wear", () => ext.packets.send("UpdateFigureData", state.picked.figure, state.picked.gender), { disabled: () => !state.picked }),
  ),
  ui.section(
    "Save what you wear now",
    ui.row(
      ui.input(null, state.ref("name")),
      ui.button("Save", () => {
        const { figure, gender } = ext.game.me;
        state.outfits = [...state.outfits, { name: state.name.trim() || `Outfit ${state.outfits.length + 1}`, figure, gender }];
        state.name = "";
      }, { disabled: () => !ext.game.me }),
    ),
  ),
]);
