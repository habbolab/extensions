const ext = oc.extension();

// The launcher has no place to save a file to.
const SAVES = !globalThis.openclientLaunch;

const pad = (number) => String(number).padStart(2, "0");
const timeOf = (at) => `${pad(new Date(at).getHours())}:${pad(new Date(at).getMinutes())}`;
const dateOf = (at) => `${new Date(at).getFullYear()}-${pad(new Date(at).getMonth() + 1)}-${pad(new Date(at).getDate())}`;
const clock = (ms) => {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours}:${pad(Math.floor(seconds / 60) % 60)}` : Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
};

const cell = (value) => {
  if (typeof value == "number") return String(value);
  const text = String(value ?? "");
  // A spreadsheet runs a cell that starts like this.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};
const csv = (head, rows) => [head, ...rows].map((row) => row.map(cell).join(",")).join("\n");

const copy = (text, note = "Copied") =>
  navigator.clipboard.writeText(text).then(() => ext.ui.toast(note), (error) => ext.fail(error, "copying"));
function save(name, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  link.download = name;
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// A long line over two lines of a card, the first in bold.
function twoLines(text, width) {
  const words = String(text).split(" ");
  let first = words.shift();
  while (words.length && ext.parts.cut(`${first} ${words[0]}`, width, "bold 12px") === `${first} ${words[0]}`) first += ` ${words.shift()}`;
  return [first, words.join(" ")];
}

ext.parts = { ...ext.parts, twoLines, SAVES, timeOf, dateOf, clock, csv, copy, save };
