const ext = oc.extension();
const { View, pages, state, locks, saved, trying, draft, isTrying, others, effectsKnown, PARTS, setsOf, useMine } = ext.parts;

const many = (number, word) => `${number.toLocaleString("en")} ${word}${number === 1 ? "" : "s"}`;
const HEADS = {
  outfits: () => ["Outfits", many(saved.outfits.length, "outfit")],
  people: () => ["People", `${others().length} in this room`],
  try: () => ["Try on", many(PARTS.reduce((sum, [type]) => sum + setsOf(type, draft.gender).length, 0), "piece")],
  random: () => ["Random", locks.coloursOnly ? "Colours only" : `${locks.kept.length} kept`],
  effects: () => ["Effects", many(effectsKnown().length, "effect")],
};
ext.parts.view = new View({
  id: "outfits", title: "Outfits", command: ":outfits",
  sections: [["outfits", "Outfits"], ["people", "People"], ["try", "Try on"], ["random", "Random"], ["effects", "Effects"]],
  pages, head: (page) => HEADS[page](), foot: () => [ext.game.me?.name ?? "", isTrying() ? "Only on your screen" : ""],
  watch: [state, locks, saved, trying, draft, ext.game],
  onOpen: () => {
    state.outfit = null;
    if (!isTrying()) useMine();
  },
});
