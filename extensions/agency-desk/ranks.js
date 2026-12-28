const ext = oc.extension();
const { xml, INK, PARTS, MOST, rules, rankNow, readRules, writeRules, addRank, removeRank, change, worn, clothesOf, seen, facts, save, copy, SAVES } = ext.parts;
const { field, action, menu, table } = xml;

const state = ext.state({ row: "name" });
// Goes up when other ranks take the place of these, so the field is filled again.
let edition = 0;
const codes = (words) => words.split(/[\s,]+/).filter(Boolean);
const TEXTS = {
  name: ["Name", (rank) => rank.name, (words) => ({ name: words.trim() })],
  motto: ["Motto has", (rank) => rank.motto, (words) => ({ motto: words })],
  badges: ["Badges needed", (rank) => rank.badges.join(", "), (words) => ({ badges: codes(words) })],
  banned: ["Badges not allowed", (rank) => rank.banned.join(", "), (words) => ({ banned: codes(words) })],
  group: ["Favourite group", (rank) => rank.group, (words) => ({ group: words })],
};
const SWITCHES = { publicProfile: "Profile must be public", onlineShown: "Online time must show", colours: "Colours must match" };

const rowsOf = (rank) =>
  !rank
    ? []
    : [
        ...Object.entries(TEXTS).map(([key, [what, value]]) => ({ key, what, value: value(rank) })),
        ...Object.entries(SWITCHES).map(([key, what]) => ({ key, what, value: rank[key] ? "Yes" : "No" })),
        ...Object.entries(rank.clothes).map(([type, part]) => ({ key: type, what: PARTS[type], value: worn(part) })),
      ];

function importRules(source) {
  let found;
  try {
    found = readRules(source);
  } catch (error) {
    return ext.ui.toast(`Not opened: ${error.message}`);
  }
  const take = () => (edition++, Object.assign(rules, { ...found, at: 0 }));
  const count = ({ ranks, script }) => `${ranks.length} ${ranks.length === 1 ? "rank" : "ranks"} and ${script.length} script ${script.length === 1 ? "line" : "lines"}`;
  if (!rules.ranks.length && !rules.script.length) return take();
  ext.ui.confirm(`Replace your ${count(rules)} with ${count(found)}?`, { title: "Agency desk" })
    .then((yes) => yes && take()).catch((error) => ext.fail(error, "opening rules"));
}
function openFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = ext.guard(() => {
    const [file] = input.files;
    if (!file) return;
    if (file.size > MOST.bytes) return ext.ui.toast("Not opened: The file is too big");
    file.text().then(importRules).catch((error) => ext.fail(error, "reading a rules file"));
  }, "opening rules");
  input.click();
}
const keepFile = () => (SAVES ? save("agency-rules.json", writeRules()) : copy(writeRules(), "Copied the rules"));

function takeClothes() {
  const figure = seen.person && facts().figure;
  if (figure) change({ clothes: clothesOf(figure) });
}
const removePart = (type) => {
  const { [type]: gone, ...clothes } = rankNow().clothes;
  change({ clothes });
};

const ranksPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "rank", "none") + menu(0, 137, w - 240, "rank_pick") + action(w - 232, 136, 112, "import", "Open file", "", 26) + action(w - 112, 136, 112, "export", SAVES ? "Save file" : "Copy rules", "", 26) +
    field(0, 169, w, "value", "") + action(0, 168, 160, "act", "", "", 26) + table(0, 202, w, h - 202, "rank_rules"),
  setUp(view) {
    view.menu("rank_pick", () => (rules.ranks.length ? rules.ranks.map((rank, at) => [at, rank.name]) : [[0, "No ranks yet"]]), rules.ref("at"));
    view.onClick("import", openFile);
    view.onClick("export", keepFile);
    view.typed("value", (words) => {
      const rank = rankNow();
      const text = rank && TEXTS[state.row];
      // Filling the field in is not typing in it.
      if (text && words !== text[1](rank)) change(text[2](words));
    });
    view.onClick("act", () => {
      const rank = rankNow();
      if (!rank) return;
      if (state.row in SWITCHES) change({ [state.row]: !rank[state.row] });
      else if (rank.clothes[state.row]) removePart(state.row);
    });
    view.table("rank_rules", [["Rule", ({ what }) => what, 0.34], ["", ({ value }) => value, 0.66]], ({ key }) => key, ({ key }) => (state.row = key));
  },
  draw(view) {
    const rank = rankNow();
    const rows = rowsOf(rank);
    const row = rows.find(({ key }) => key === state.row) ?? rows[0];
    view.tables.rank_rules.show(rows, row ?? null);
    const text = rank && TEXTS[row.key];
    // The box around a field has no name.
    view.find("value").parent.visible = Boolean(text);
    view.show("act", Boolean(rank) && !text);
    if (row) view.write("act", row.key in SWITCHES ? (rank[row.key] ? "Not needed" : "Needed") : "Remove clothing");
    // Only when another rule or rank is shown, so what is typed stays as typed.
    const showing = rank ? `${edition} ${rules.at} ${row.key}` : "";
    if (text && (view.filled !== showing || view.win.element !== view.filledIn)) {
      view.fill("value", text[1](rank));
      Object.assign(view, { filled: showing, filledIn: view.win.element });
    }
    if (!text) view.filled = "";
    view.show("value_hint", false);
    const add = ["New rank", () => (edition++, addRank(), (state.row = "name"))];
    if (!rank) return view.card("rank", { title: "No ranks yet", buttons: [add] });
    const count = (number, one) => `${number} ${one}${number === 1 ? "" : "s"}`;
    view.card("rank", {
      title: rank.name, from: `${count(rank.badges.length, "badge")}, ${count(Object.keys(rank.clothes).length, "piece")} of clothing`,
      status: rank.motto && `Motto has ${rank.motto}`, tone: INK.green, counts: count(rules.ranks.length, "rank"), line: seen.person ? `Chosen: ${seen.person.name}` : "",
      buttons: [add, seen.person && ["Take clothes", takeClothes], ["Delete rank", async () => (await ext.ui.confirm(`Delete the rank ${rank.name}?`, { title: "Agency desk" })) && (edition++, removeRank())]],
    });
  },
};

ext.parts = { ...ext.parts, importRules, ranksPage };
