const ext = oc.extension();
const { xml, data, winsOf, givePrize, forget, winnersCsv, prizesCsv, dateOf, timeOf, copy, save, SAVES } = ext.parts;
const { field, action, table } = xml;

const state = ext.state({ winner: 0, winnerFind: "", prize: 0, prizeFind: "", name: "", what: "" });
const has = (word, ...values) => values.some((value) => value.toLowerCase().includes(word.trim().toLowerCase()));
const when = ({ at }) => `${dateOf(at).slice(5)} ${timeOf(at)}`;
const chosen = (rows, key) => rows.find((row) => row.key === key) ?? rows[0];

const exported = (name, text) => [
  ["Copy CSV", () => copy(text(), "Copied the list")],
  SAVES ? ["Save", () => save(`${name}-${dateOf(Date.now())}.csv`, text())] : null,
];

const winners = () => data.winners.filter((entry) => has(state.winnerFind, entry.name, entry.room));
const winnersPage = {
  xml: (w, h) => xml.about(0, 0, w, "winner", "none") + field(0, 137, w - 228, "winner_find", "Search") + action(w - 220, 136, 108, "winner_prize", "Give prize", "", 26) + action(w - 104, 136, 104, "winner_drop", "Remove", "", 26) + table(0, 170, w, h - 170, "winners"),
  setUp(view) {
    view.typed("winner_find", (word) => (state.winnerFind = word));
    view.onClick("winner_prize", () => {
      const entry = chosen(winners(), state.winner);
      if (!entry) return;
      state.name = entry.name;
      view.go("prizes");
    });
    view.onClick("winner_drop", () => chosen(winners(), state.winner) && forget("winners", chosen(winners(), state.winner).key));
    view.table("winners", [["When", when, 0.22], ["Name", ({ name }) => name, 0.32], ["Points", ({ score }) => score, 0.13], ["Room", ({ room }) => room, 0.33]], ({ key }) => key, ({ key }) => (state.winner = key));
  },
  draw(view) {
    const rows = winners();
    const entry = chosen(rows, state.winner);
    view.tables.winners.show(rows, entry ?? null);
    if (!entry) return view.card("winner", { title: data.winners.length ? "Nobody found" : "No winners yet" });
    const wins = winsOf(entry.id);
    view.card("winner", { title: entry.name, from: `${dateOf(entry.at)} ${timeOf(entry.at)}`, status: `Won ${wins === 1 ? "once" : `${wins} times`}`, counts: `${entry.score} ${entry.score === 1 ? "point" : "points"}`, line: entry.room, buttons: exported("winners", winnersCsv) });
  },
};

const prizes = () => data.prizes.filter((entry) => has(state.prizeFind, entry.name, entry.prize, entry.room));
const prizesPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "prize", "none") + field(0, 137, 160, "name", "Name") + field(168, 137, w - 288, "what", "What you gave") + action(w - 112, 136, 112, "add", "Add", "green", 26) +
    field(0, 169, w - 112, "prize_find", "Search") + action(w - 104, 168, 104, "prize_drop", "Remove", "", 26) + table(0, 202, w, h - 202, "prizes"),
  setUp(view) {
    view.typed("name", (word) => (state.name = word));
    view.typed("what", (word) => (state.what = word));
    view.typed("prize_find", (word) => (state.prizeFind = word));
    view.onClick("add", () => {
      if (!givePrize(state.name, state.what)) return ext.ui.toast("Give it a name and a prize");
      Object.assign(state, { name: "", what: "", prize: 0 });
    });
    view.onClick("prize_drop", () => chosen(prizes(), state.prize) && forget("prizes", chosen(prizes(), state.prize).key));
    view.table("prizes", [["When", when, 0.22], ["Name", ({ name }) => name, 0.28], ["Prize", ({ prize }) => prize, 0.5]], ({ key }) => key, ({ key }) => (state.prize = key));
  },
  draw(view) {
    for (const name of ["name", "what"]) {
      if (view.valueOf(name) !== state[name]) view.fill(name, state[name]);
      view.show(`${name}_hint`, !state[name]);
    }
    const rows = prizes();
    const entry = chosen(rows, state.prize);
    view.tables.prizes.show(rows, entry ?? null);
    if (!entry) return view.card("prize", { title: data.prizes.length ? "Nothing found" : "Nothing handed out" });
    view.card("prize", { title: entry.name, from: `${dateOf(entry.at)} ${timeOf(entry.at)}`, status: entry.prize, counts: entry.room, line: `${data.prizes.length} handed out`, buttons: exported("prizes", prizesCsv) });
  },
};

ext.parts = { ...ext.parts, winnersPage, prizesPage };
