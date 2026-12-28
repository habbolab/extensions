const ext = oc.extension();
const { roomName, csv, clock, dateOf, timeOf } = ext.parts;

const MINUTE = 60_000;
const MOST = 500;
const KEPT = 500;

const duty = ext.state({ stations: [], record: null, minutes: 45, grace: 5 }, { persist: "duty" });

// Time somebody was there: what is banked, and the stretch that is running.
const served = (entry, now = Date.now()) => entry.banked + (entry.since ? now - entry.since : 0);
function mark(entry, present, now) {
  if (present) {
    entry.since ||= now;
    entry.last = now;
  } else if (entry.since) {
    entry.banked += now - entry.since;
    entry.since = 0;
  }
}
const running = ({ state }) => state === "running";
// Time nobody watched does not count.
function restore() {
  const entries = [...duty.stations.filter(running), ...Object.values(duty.record?.people ?? {})];
  for (const entry of entries) {
    if (!entry.since) continue;
    const until = Math.max(entry.since, entry.last);
    mark(entry, false, until);
    if ("state" in entry) entry.away = until;
  }
}

const here = (room, id) => ext.game.room?.id === room && ext.game.room.users.some((user) => user.kind === "user" && user.id === id);

let kept = 0;
function sync(now = Date.now()) {
  let changed = false;
  for (const station of duty.stations.filter(running)) {
    const present = here(station.room, station.id);
    const before = station.since;
    const late = station.away && now - station.away > duty.grace * MINUTE;
    if (!late) mark(station, present, now);
    station.away = present && !late ? 0 : station.away || now;
    if (late) station.state = "broken";
    else if (served(station, now) >= station.minutes * MINUTE) {
      station.state = "done";
      mark(station, false, now);
      ext.ui.toast(`${station.name} has done ${station.minutes} minutes`);
    }
    changed ||= before !== station.since || !running(station);
  }
  const { record } = duty;
  if (record?.on) {
    const users = ext.game.room?.id === record.room ? ext.game.room.users.filter((user) => user.kind === "user") : [];
    for (const { id, name } of users) {
      if (record.people[id] || Object.keys(record.people).length >= MOST) continue;
      record.people[id] = { id, name, first: now, last: now, banked: 0, since: 0 };
      changed = true;
    }
    for (const person of Object.values(record.people)) {
      const before = person.since;
      mark(person, users.some(({ id }) => id === person.id), now);
      changed ||= before !== person.since;
    }
  }
  const busy = record?.on || duty.stations.some(running);
  if (!changed && !(busy && now - kept > 10_000)) return;
  kept = now;
  Object.assign(duty, { stations: [...duty.stations], record: record && { ...record } });
}

function startStation({ id, name, figure }, now = Date.now()) {
  if (!ext.game.room || duty.stations.some((station) => station.id === id && running(station))) return false;
  const station = { key: Math.max(0, ...duty.stations.map(({ key }) => key)) + 1, id, name, figure, room: ext.game.room.id, roomName: roomName(), minutes: duty.minutes, start: now, banked: 0, since: 0, last: now, away: 0, state: "running" };
  duty.stations = [station, ...duty.stations].slice(0, KEPT);
  sync(now);
  return true;
}
function endStation(key, now = Date.now()) {
  const station = duty.stations.find((each) => each.key === key && running(each));
  if (!station) return;
  mark(station, false, now);
  station.state = "stopped";
  duty.stations = [...duty.stations];
}
const removeStation = (key) => (duty.stations = duty.stations.filter((station) => station.key !== key));

function startRecord(now = Date.now()) {
  if (!ext.game.room) return false;
  const again = duty.record?.room === ext.game.room.id ? duty.record : null;
  duty.record = { ...(again ?? { room: ext.game.room.id, start: now, people: {} }), roomName: roomName(), by: ext.game.me?.name ?? "", on: true, end: 0 };
  sync(now);
  return true;
}
function stopRecord(now = Date.now()) {
  if (!duty.record?.on) return;
  for (const person of Object.values(duty.record.people)) mark(person, false, now);
  duty.record = { ...duty.record, on: false, end: now };
}
const clearRecord = () => (duty.record = null);

const STATES = { done: "Done", broken: "Broken off", stopped: "Stopped" };
const stateOf = (station, now = Date.now()) => STATES[station.state] ?? (station.away ? `Away ${clock(now - station.away)}` : "Serving");
const stamp = (at) => (at ? `${dateOf(at)} ${timeOf(at)}` : "");
const minutes = (entry, now) => Math.floor(served(entry, now) / MINUTE);
const stationsCsv = (now = Date.now()) =>
  csv(["name", "started", "minutes served", "station minutes", "state", "room"], duty.stations.map((station) => [station.name, stamp(station.start), minutes(station, now), station.minutes, stateOf(station, now), station.roomName]));
const recordCsv = (now = Date.now()) => {
  const { record } = duty;
  return csv(
    ["name", "first seen", "last seen", "minutes present", "room", "recorded by", "record from", "record to"],
    Object.values(record?.people ?? {}).map((person) => [person.name, stamp(person.first), stamp(person.last), minutes(person, now), record.roomName, record.by, stamp(record.start), stamp(record.end || now)]),
  );
};

restore();
ext.parts = { ...ext.parts, duty, served, sync, restore, startStation, endStation, removeStation, startRecord, stopRecord, clearRecord, stateOf, stationsCsv, recordCsv };
