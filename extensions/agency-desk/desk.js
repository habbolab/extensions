const ext = oc.extension();
const { View, rules, duty, seen, run, sync, roomId, roomName, onVisit, picking, stopPicking, checkPage, ranksPage, trainingPage, stationsPage, attendancePage } = ext.parts;

const TITLES = { check: "Check", ranks: "Ranks", training: "Training", stations: "Stations", attendance: "Attendance" };
const many = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;
const serving = () => duty.stations.filter(({ state }) => state === "running").length;
const HEADS = {
  check: () => (picking.on ? "Click somebody to check them" : roomId() ? "What you can see against your rules" : "You are not in a room"),
  ranks: () => many(rules.ranks.length, "rank"),
  training: () => many(rules.script.length, "line"),
  stations: () => `${serving()} serving`,
  attendance: () => (duty.record?.on ? "Recording" : "Not recording"),
};

const view = new View({
  id: "agency_desk",
  title: "Agency desk",
  command: ":desk",
  sections: Object.entries(TITLES),
  pages: { check: checkPage, ranks: ranksPage, training: trainingPage, stations: stationsPage, attendance: attendancePage },
  head: (page) => [TITLES[page], HEADS[page]()],
  foot: () => [roomId() ? roomName() : "No room", serving() ? `${serving()} on a station` : ""],
  watch: [rules, duty, seen, run, picking, ext.game, { watch: onVisit }],
});
view.state.watch((key, page) => key === "page" && page !== "check" && stopPicking());

const soon = () => ext.setTimeout(sync, 0);
for (const event of ["userJoin", "userLeave", "roomEnter", "roomLeave"]) ext.game.on(event, soon);
ext.setInterval(() => {
  sync();
  if (serving() || duty.record?.on) view.render();
}, 1000);
