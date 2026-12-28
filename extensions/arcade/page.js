const ext = oc.extension();
const { View, xml, INK, LEVELS, NAMES, kept, hud, listOf, scoresOf, forgetScores, start, roomId, onVisit } = ext.parts;
const { about, menu, table, CARD } = xml;

const picked = ext.state({ game: "snake", level: 0 }, { persist: true });
const state = ext.state({ problem: "" });
onVisit((named) => !named && (state.problem = ""));
const list = () => listOf(picked.game, picked.level);

// The furni on the card, as the client draws it.
const PICTURES = { snake: "hween_c19_slimeblob", sokoban: "party_crate1_4", towers: "penguin_robot" };
const pictures = new Map();
function picture(game) {
  if (pictures.has(game)) return pictures.get(game);
  const data = ext.game.engine?.sessionDataManager?.getFloorItemDataByName(PICTURES[game], 0);
  if (!data) return "";
  pictures.set(game, "");
  // Onto a canvas of the page at twice the size: only that one gives its picture as an address.
  const keep = (bitmap) => {
    const source = bitmap.getSyncedSurfaceCanvas();
    const card = Object.assign(document.createElement("canvas"), { width: 130, height: 106 });
    const pen = card.getContext("2d");
    pen.imageSmoothingEnabled = false;
    const times = Math.min(2, Math.floor(Math.min(130 / source.width, 106 / source.height))) || 1;
    pen.drawImage(source, Math.round((130 - source.width * times) / 2), Math.round((106 - source.height * times) / 2), source.width * times, source.height * times);
    pictures.set(game, card.toDataURL());
    view.render();
  };
  const found = ext.game.engine.getFurnitureImage(data.id, new (oc.class("Vector3d"))(90), 64, { imageReady: (_, bitmap) => keep(bitmap), imageFailed: () => {} });
  if (found.id === 0 && found.data) keep(found.data);
  return pictures.get(game);
}

async function clear() {
  const chosen = list();
  if (await ext.ui.confirm(`Clear the ${scoresOf(chosen).length} scores of this game?`)) forgetScores(chosen);
}
function play() {
  state.problem = start(picked.game, picked.level);
  if (!state.problem) view.close();
}

const pages = {
  games: {
    xml(w, h) {
      const half = Math.floor((w - 8) / 2);
      return about(0, 0, w, "game") + menu(0, CARD + 8, half, "games") + menu(half + 8, CARD + 8, half, "levels") + table(0, CARD + 40, w, h - CARD - 40, "scores");
    },
    setUp(view) {
      view.menu("games", Object.entries(NAMES), { get: () => picked.game, set: (value) => Object.assign(state, { problem: "" }) && (picked.game = value) });
      view.menu("levels", LEVELS.map((_, n) => [n, `Level ${n + 1}`]), { get: () => picked.level, set: (value) => (picked.level = value) });
      view.table("scores", [["", (row) => row.place, 0.15], ["Best", (row) => row.score, 0.4], ["Date", (row) => row.when, 0.45]], (row) => row.place);
    },
    draw(view) {
      const scores = scoresOf(list());
      const sokoban = picked.game === "sokoban";
      view.show("levels", sokoban);
      view.card("game", {
        picture: picture(picked.game),
        title: NAMES[picked.game],
        from: sokoban ? `Level ${picked.level + 1} of ${LEVELS.length}` : "",
        status: state.problem || (roomId() ? "" : "No room"),
        tone: state.problem ? INK.red : INK.grey,
        counts: scores.length ? `Best ${scores[0].score}${sokoban ? " moves" : ""}` : "No score yet",
        buttons: [roomId() ? ["Play", play] : null, scores.length ? ["Clear scores", clear] : null],
      });
      view.tables.scores.show(scores.map((row, n) => ({ ...row, place: n + 1 })));
    },
  },
};

const view = new View({
  id: "arcade",
  title: "Arcade",
  width: 560,
  height: 480,
  command: ":arcade",
  pages,
  head: () => ["Arcade", NAMES[picked.game]],
  watch: [ext.game, kept, picked, state, hud, { watch: onVisit }],
});
ext.parts.view = view;
