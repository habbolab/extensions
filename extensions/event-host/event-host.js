const ext = oc.extension();
const { View, data, live, tick, roomId, roomName, onVisit, picking, stopPicking, queuePage, winnersPage, prizesPage, linesPage } = ext.parts;

const TITLES = { queue: "Queue", winners: "Winners", prizes: "Prizes", lines: "Lines" };
const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const HEADS = {
  queue: () => (picking.on ? "Click somebody to add them" : live.open && data.word ? `Say ${data.word} to join` : `${many(data.players.length, "player")} in the queue`),
  winners: () => many(data.winners.length, "winner"),
  prizes: () => `${data.prizes.length} handed out`,
  lines: () => many(data.lines.length, "line"),
};

const view = new View({
  id: "event_host",
  title: "Event host",
  command: ":host",
  sections: Object.entries(TITLES),
  pages: { queue: queuePage, winners: winnersPage, prizes: prizesPage, lines: linesPage },
  head: (page) => [TITLES[page], HEADS[page]()],
  foot: () => [roomId() ? roomName() : "No room", many(data.players.length, "player")],
  watch: [data, live, picking, ext.game, { watch: onVisit }],
});
view.state.watch((key, page) => key === "page" && page !== "queue" && stopPicking());
ext.setInterval(() => {
  tick();
  if (live.ends) view.render();
}, 500);
