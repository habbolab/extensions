const ext = oc.extension();

const PARTS = { ha: "Hat", he: "Head item", ea: "Glasses", fa: "Face item", ch: "Shirt", cp: "Print", cc: "Jacket", ca: "Neck item", lg: "Trousers", wa: "Belt", sh: "Shoes" };
const MOST = { ranks: 40, script: 100, badges: 10, colours: 4, bytes: 64 * 1024 };
const LONGEST = { name: 40, motto: 50, group: 60, line: 100 };
const BADGE = /^[\w-]{1,40}$/;
const FORMAT = { format: "agency-desk", version: 1 };
const RANK = ["name", "motto", "badges", "banned", "group", "clothes", "colours", "publicProfile", "onlineShown"];

const data = ext.state({ ranks: [], script: [], at: 0 }, { persist: "rules" });
const rankNow = () => data.ranks[data.at] ?? data.ranks[0] ?? null;

const clothesOf = (figure) =>
  Object.fromEntries(
    String(figure ?? "").split(".").map((part) => part.split("-"))
      .filter(([type, set]) => Object.hasOwn(PARTS, type) && Number(set) > 0)
      .map(([type, set, ...colours]) => [type, { set: Number(set), colours: colours.filter(Boolean).map(Number).slice(0, MOST.colours) }]),
  );

const fail = (words) => {
  throw new Error(words);
};
const plain = (value) => value !== null && typeof value == "object" && !Array.isArray(value);
const only = (value, keys, what) => {
  if (!plain(value) || Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) fail(`${what} must have exactly: ${keys.join(", ")}`);
};
const text = (value, longest, what, empty = true) => {
  if (typeof value != "string" || value.length > longest || /[\u0000-\u001f\u007f]/.test(value) || (!empty && !value.trim())) fail(`${what} is not a text of at most ${longest} characters`);
};
const list = (value, most, what) => {
  if (!Array.isArray(value) || value.length > most) fail(`${what} is not a list of at most ${most}`);
};
const whole = (value) => Number.isInteger(value) && value >= 0 && value < 1e9;

function checkRank(rank) {
  only(rank, RANK, "A rank");
  text(rank.name, LONGEST.name, "A rank name", false);
  text(rank.motto, LONGEST.motto, "A motto");
  text(rank.group, LONGEST.group, "A group");
  for (const key of ["badges", "banned"]) {
    list(rank[key], MOST.badges, "Badges");
    if (!rank[key].every((code) => typeof code == "string" && BADGE.test(code))) fail("A badge code has letters, digits, - and _ only");
  }
  for (const key of ["colours", "publicProfile", "onlineShown"]) if (typeof rank[key] != "boolean") fail(`${key} is not true or false`);
  if (!plain(rank.clothes)) fail("Clothes are not a list of parts");
  for (const [type, part] of Object.entries(rank.clothes)) {
    if (!Object.hasOwn(PARTS, type)) fail(`${type.slice(0, 10)} is not a piece of clothing`);
    only(part, ["set", "colours"], "Clothing");
    list(part.colours, MOST.colours, "Colours");
    if (!whole(part.set) || !part.colours.every(whole)) fail("Clothing is given by numbers");
  }
}

// Takes all of a file or nothing of it.
function readRules(source) {
  if (source.length > MOST.bytes) fail("The file is too big");
  let file;
  try {
    file = JSON.parse(source);
  } catch {
    fail("The file is not JSON");
  }
  only(file, ["format", "version", "ranks", "script"], "The file");
  if (file.format !== FORMAT.format || file.version !== FORMAT.version) fail("This is not a rules file of Agency desk");
  list(file.ranks, MOST.ranks, "Ranks");
  list(file.script, MOST.script, "The script");
  file.ranks.forEach(checkRank);
  if (new Set(file.ranks.map(({ name }) => name)).size !== file.ranks.length) fail("Two ranks have the same name");
  for (const line of file.script) text(line, LONGEST.line, "A script line", false);
  return { ranks: file.ranks, script: file.script };
}
const writeRules = () => JSON.stringify({ ...FORMAT, ranks: data.ranks, script: data.script }, null, 1);

const newRank = (name) => ({ name, motto: "", badges: [], banned: [], group: "", clothes: {}, colours: true, publicProfile: true, onlineShown: true });
function addRank() {
  if (data.ranks.length >= MOST.ranks) return;
  let number = data.ranks.length + 1;
  while (data.ranks.some(({ name }) => name === `Rank ${number}`)) number++;
  data.ranks = [...data.ranks, newRank(`Rank ${number}`)];
  data.at = data.ranks.length - 1;
}
const removeRank = () => {
  const gone = rankNow();
  data.ranks = data.ranks.filter((rank) => rank !== gone);
  data.at = 0;
};
// Only what a file could hold as well.
function change(changes) {
  const rank = rankNow();
  if (!rank) return false;
  const next = { ...rank, ...changes };
  try {
    checkRank(next);
  } catch {
    return false;
  }
  if (data.ranks.some((other) => other !== rank && other.name === next.name)) return false;
  data.ranks = data.ranks.map((other) => (other === rank ? next : other));
  return true;
}

const worn = (part) => (part ? `${part.set}${part.colours.length ? `, colour ${part.colours.join(" and ")}` : ""}` : "none");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// What the rank asks against what is known. ok is null while it is not read.
function check(rank, { motto, figure, badges, profile }) {
  const rows = [];
  const row = (what, needs, has, ok) => rows.push({ what, needs, has: ok === null ? "Not read" : has, ok });
  const wearing = badges && (badges.join(", ") || "none");
  if (rank.motto) row("Motto", rank.motto, motto || "empty", motto === null ? null : motto.toLowerCase().includes(rank.motto.toLowerCase()));
  const has = (code) => badges.some((each) => same(each, code));
  for (const code of rank.badges) row("Badge", code, wearing, badges && has(code));
  for (const code of rank.banned) row("Not allowed", code, wearing, badges && !has(code));
  const on = clothesOf(figure);
  for (const [type, part] of Object.entries(rank.clothes)) {
    const mine = on[type];
    const fits = mine?.set === part.set && (!rank.colours || part.colours.join() === mine.colours.join());
    row(PARTS[type], worn(rank.colours ? part : { ...part, colours: [] }), worn(mine), figure ? fits : null);
  }
  if (rank.group) row("Favourite group", rank.group, profile?.group || "none", profile ? same(profile.group, rank.group) : null);
  if (rank.publicProfile) row("Profile", "Public", profile?.hidden ? "Private" : "Public", profile ? !profile.hidden : null);
  if (rank.onlineShown) row("Online time", "Shown", profile?.online === 2 ? "Hidden" : "Shown", profile ? profile.online !== 2 : null);
  return rows;
}
function verdict(rank, rows) {
  const missing = rows.filter(({ ok }) => ok === false).length;
  if (missing) return `${missing} of ${rows.length} missing`;
  if (rows.some(({ ok }) => ok === null)) return "Not read yet";
  return `Meets ${rank.name}`;
}

ext.parts = { ...ext.parts, PARTS, MOST, LONGEST, rules: data, rankNow, clothesOf, readRules, writeRules, addRank, removeRank, change, worn, check, verdict };
