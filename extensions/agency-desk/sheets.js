const ext = oc.extension();
const { xml, INK, duty, served, startStation, endStation, removeStation, startRecord, stopRecord, clearRecord, stateOf, stationsCsv, recordCsv, userOf, clock, timeOf, dateOf, copy, save, SAVES, roomName, roomId } = ext.parts;
const { field, action, menu, table } = xml;

const LENGTHS = [15, 30, 45, 60].map((count) => [count, `${count} minutes`]);
const GRACE = [0, 2, 5, 10].map((count) => [count, count ? `${count} minutes away` : "No time away"]);
const state = ext.state({ station: 0, find: "" });

const exported = (name, text) => [
  ["Copy CSV", () => copy(text(), "Copied the list")],
  SAVES ? ["Save", () => save(`${name}-${dateOf(Date.now())}.csv`, text())] : null,
];
const startFor = (id) => {
  const user = userOf(id);
  if (!user) return;
  if (startStation(user)) state.station = 0;
  else ext.ui.toast(`${user.name} is on a station already`);
};
// A record of another room is not carried on, so it is only given up on purpose.
async function begin() {
  const old = duty.record;
  const count = Object.keys(old?.people ?? {}).length;
  if (count && roomId() && old.room !== roomId() && !(await ext.ui.confirm(`Throw away the record of ${count} ${count === 1 ? "person" : "people"} in ${old.roomName}?`, { title: "Agency desk" }))) return;
  if (!startRecord()) ext.ui.toast("You are not in a room");
}
const chosen = () => duty.stations.find(({ key }) => key === state.station) ?? duty.stations[0];
const starters = () => [[0, "Start a station for"], ...(ext.game.room?.users ?? []).filter(({ kind }) => kind === "user").map(({ id, name }) => [id, name]).sort((a, b) => a[1].localeCompare(b[1]))];

const stationsPage = {
  xml: (w, h) =>
    xml.about(0, 0, w, "station", "avatar") + menu(0, 137, w - 404, "starter") + menu(w - 396, 137, 120, "length") + menu(w - 268, 137, 156, "grace") + action(w - 104, 136, 104, "drop", "Remove", "", 26) + table(0, 170, w, h - 170, "stations"),
  setUp(view) {
    view.menu("starter", starters, { get: () => 0, set: startFor });
    view.menu("length", LENGTHS, duty.ref("minutes"));
    view.menu("grace", GRACE, duty.ref("grace"));
    view.onClick("drop", () => chosen() && removeStation(chosen().key));
    view.table("stations", [["Name", ({ name }) => name, 0.38], ["Served", (station) => clock(served(station)), 0.17], ["Station", ({ minutes }) => `${minutes} min`, 0.17], ["", (station) => stateOf(station), 0.28]], ({ key }) => key, ({ key }) => (state.station = key));
  },
  draw(view) {
    const station = chosen();
    view.tables.stations.show(duty.stations, station ?? null);
    if (!station) return view.card("station", { title: "No stations" });
    const busy = station.state === "running";
    view.card("station", {
      figure: station.figure, title: station.name, from: `Started ${timeOf(station.start)}, ${station.roomName}`, status: stateOf(station),
      tone: station.state === "broken" ? INK.red : station.away && busy ? INK.amber : INK.green, counts: `${clock(served(station))} of ${clock(station.minutes * 60_000)}`,
      buttons: [busy && ["Stop", () => endStation(station.key)], ...exported("stations", stationsCsv)].filter((button, at) => at || button),
    });
  },
};

const people = () => Object.values(duty.record?.people ?? {}).filter(({ name }) => name.toLowerCase().includes(state.find.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
const attendancePage = {
  xml: (w, h) => xml.about(0, 0, w, "record", "none") + field(0, 137, w - 120, "attend_find", "Search") + action(w - 112, 136, 112, "fresh", "New record", "", 26) + table(0, 170, w, h - 170, "attendance"),
  setUp(view) {
    view.typed("attend_find", (word) => (state.find = word));
    view.onClick("fresh", async () => duty.record && (await ext.ui.confirm(`Throw away the record of ${Object.keys(duty.record.people).length} people?`, { title: "Agency desk" })) && clearRecord());
    view.table("attendance", [["Name", ({ name }) => name, 0.4], ["First seen", ({ first }) => timeOf(first), 0.2], ["Last seen", ({ last }) => timeOf(last), 0.2], ["Present", (person) => clock(served(person)), 0.2]], ({ id }) => id);
  },
  draw(view) {
    view.tables.attendance.show(people());
    const { record } = duty;
    const start = ["Start recording", ext.guard(() => begin().catch((error) => ext.fail(error, "recording")), "recording")];
    if (!record) return view.card("record", { title: "Not recording", from: roomId() ? roomName() : "You are not in a room", buttons: [start] });
    const count = Object.keys(record.people).length;
    const away = record.on && roomId() !== record.room;
    view.card("record", {
      title: record.roomName, from: `Recorded by ${record.by}`, status: record.on ? (away ? "Waiting until you are back" : `Recording since ${timeOf(record.start)}`) : `Stopped at ${timeOf(record.end)}`,
      tone: away ? INK.amber : record.on ? INK.green : INK.soft, counts: `${count} ${count === 1 ? "person" : "people"}`, line: dateOf(record.start),
      buttons: [record.on ? ["Stop", () => stopRecord()] : start, ...exported("attendance", recordCsv)],
    });
  },
};

ext.parts = { ...ext.parts, stationsPage, attendancePage };
