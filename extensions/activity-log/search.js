const { TYPES, groupOf, labelOf } = oc.extension().parts;

const FILTER = /(-?)(?:(from|room|type|on|after|before):)?(?:"([^"]*)"|(\S+))/gi;
const DAY = 86_400_000;

const dayOf = (text) => {
  const today = new Date().setHours(0, 0, 0, 0);
  if (text === "today") return today;
  if (text === "yesterday") return new Date(today - DAY / 2).setHours(0, 0, 0, 0);
  const found = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  return found ? new Date(+found[1], found[2] - 1, +found[3]).getTime() : null;
};
const nextDay = (at) => new Date(at + DAY * 1.5).setHours(0, 0, 0, 0);

const typeMatches = (type, text) => type === text || groupOf(type) === text || labelOf(type).toLowerCase().includes(text);

// `from:muts type:trade after:2026-12-01 "hc sofa" -bot` as a test for one event. Dates also say where to look.
function parse(query) {
  const tests = [];
  let from = -Infinity;
  let to = Infinity;
  for (const [, minus, field, quoted, bare] of String(query).toLowerCase().matchAll(FILTER)) {
    const text = quoted ?? bare;
    if (!text) continue;
    const day = field && ["on", "after", "before"].includes(field) ? dayOf(text) : null;
    if (day !== null) {
      if (field !== "before") from = Math.max(from, field === "after" ? nextDay(day) : day);
      if (field !== "after") to = Math.min(to, field === "before" ? day : nextDay(day));
      continue;
    }
    const has = (value) => String(value ?? "").toLowerCase().includes(text);
    const test = {
      from: (event) => has(event.name),
      room: (event, room) => String(event.room) === text || has(room),
      type: (event) => typeMatches(event.type, text),
    }[field] ?? ((event, room) => has(event.name) || has(event.text) || has(room) || has(labelOf(event.type)));
    tests.push(minus ? (...args) => !test(...args) : test);
  }
  return { from, to, matches: (event, room) => event.at >= from && event.at < to && tests.every((test) => test(event, room)) };
}

const pad = (number) => String(number).padStart(2, "0");
const dateOf = (at) => ((date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`)(new Date(at));
const timeOf = (at) => new Date(at).toTimeString().slice(0, 8);
const ago = (at) => {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
};
const lasted = (ms) => {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return `${Math.round(ms / 1000)} s`;
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

const line = (event, room) =>
  [dateOf(event.at), timeOf(event.at), room && `[${room}]`, labelOf(event.type), event.name && `${event.name}:`, event.text].filter(Boolean).join(" ");
const cell = (value) => {
  const text = String(value ?? "");
  // A spreadsheet runs a cell that starts like this.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};
const csv = (events, roomOf) =>
  [["date", "time", "type", "name", "text", "room", "room id"], ...events.map((event) => [dateOf(event.at), timeOf(event.at), event.type, event.name, event.text, roomOf(event.room), event.room])]
    .map((row) => row.map(cell).join(","))
    .join("\n");

Object.assign(oc.extension().parts, { parse, dateOf, timeOf, ago, lasted, line, csv, isType: (type) => type in TYPES });
