const ext = oc.extension();
const { xml, INK, data, live, playerOf, up, winsOf, add, remove, clear, give, next, point, win, say, fill, clock, picking, pickUser, stopPicking, cut } = ext.parts;
const { field, action, menu, checkbox, table } = xml;

const TIMES = [[30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [300, "5 minutes"], [0, "No timer"]];
const state = ext.state({ chosen: 0, line: 0 });

const shown = () => playerOf(state.chosen) ?? up() ?? data.players[0];
const lineOf = () => data.lines.find(({ id }) => id === state.line) ?? data.lines[0];
const winsText = (player) => {
  const wins = winsOf(player.id);
  return wins ? `Won ${wins === 1 ? "once" : `${wins} times`}` : "";
};
const points = (score) => `${score} ${score === 1 ? "point" : "points"}`;
const turnText = (player) => {
  if (player.id !== data.turn) return "Waiting";
  if (live.over) return "Time is up";
  return live.ends ? `Up now, ${clock(Math.max(0, live.ends - Date.now() + 999))} left` : "Up now";
};

const toggleClicks = () => (picking.on ? stopPicking() : pickUser((user) => add(user) && (state.chosen = user.id), true));

const queuePage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "player", "avatar") +
    action(0, 136, 110, "clicks", "Add by click", "", 26) + field(118, 137, w - 370, "word", "Join word") + checkbox(w - 244, 138, 66, "open", "Open") + menu(w - 174, 137, 114, "time") + action(w - 52, 136, 52, "clear", "Clear", "", 26) +
    menu(0, 169, w - 210, "line") + action(w - 202, 168, 70, "say", "Say", "", 26) + action(w - 124, 168, 38, "less", "-1", "", 26) + action(w - 78, 168, 78, "out", "Remove", "", 26) +
    table(0, 202, w, h - 202, "queue"),
  setUp(view) {
    view.fill("word", data.word);
    view.typed("word", (word) => (data.word = word.trim().slice(0, 30)));
    view.box("open", live.ref("open"));
    view.menu("time", TIMES, data.ref("seconds"));
    view.menu("line", () => (data.lines.length ? data.lines.map(({ id, text }) => [id, cut(fill(text, shown()) ?? text, view.w - 250)]) : [[0, "No lines"]]), { get: () => lineOf()?.id ?? 0, set: (id) => (state.line = id) });
    view.onClick("clicks", toggleClicks);
    view.onClick("say", () => lineOf() && say(lineOf().text, shown()));
    view.onClick("less", () => shown() && point(shown().id, -1));
    view.onClick("out", () => shown() && remove(shown().id));
    view.onClick("clear", async () => data.players.length && (await ext.ui.confirm(`Take all ${data.players.length} players out of the queue?`, { title: "Event host" })) && clear());
    view.table("queue", [["Name", ({ name }) => name, 0.4], ["Points", ({ score }) => score, 0.13], ["Turn", (player) => (player.id === data.turn ? "Up now" : ""), 0.2], ["Wins", winsText, 0.27]], ({ id }) => id, ({ id }) => (state.chosen = id));
  },
  draw(view) {
    const player = shown();
    view.write("clicks", picking.on ? "Stop adding" : "Add by click");
    view.show("word_hint", !view.valueOf("word"));
    view.tables.queue.show(data.players, player ?? null);
    if (!player) return view.card("player", { title: "Nobody in the queue" });
    const turn = turnText(player);
    view.card("player", {
      figure: player.figure, title: player.name, status: turn, tone: turn === "Time is up" ? INK.red : turn === "Waiting" ? INK.soft : INK.green,
      from: `Player ${data.players.indexOf(player) + 1} of ${data.players.length}`, counts: points(player.score), line: winsText(player),
      buttons: [
        data.turn && player.id !== data.turn && state.chosen === player.id ? ["Give turn", () => ((state.chosen = 0), give(player.id))] : ["Next turn", () => ((state.chosen = 0), next())],
        ["+1 point", () => point(player.id, 1)],
        ["Winner", () => (win(player.id), ext.ui.toast(`${player.name} is on the winners list`))],
      ],
    });
  },
};

ext.parts.queuePage = queuePage;
