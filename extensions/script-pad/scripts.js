const ext = oc.extension();
const HEAD = /^\/\/ ={3,} script: (.*?) ={3,}[ \t]*$/;
const NAME = 60;

const EXAMPLES = [
  ["Greet who comes in", `// Whispers hello to everybody who comes in, once each.
const greeted = new Set();
let entered = 0;

on("roomEnter", () => {
  entered = Date.now();
});

on("userJoin", async ({ user }) => {
  // Right after you enter, everybody who was already there joins too.
  if (Date.now() - entered < 3000) return;
  if (user.kind !== "user" || user.id === game.me.id || greeted.has(user.id)) return;
  greeted.add(user.id);
  await wait(1500);
  if (!game.room?.user(user.name)) return;
  game.whisper(user.name, \`Hi \${user.name}!\`);
  log("Greeted", user.name);
});
`],
  ["Count dice", `// Counts what the dice in the room show.
const counts = [0, 0, 0, 0, 0, 0];

packets.intercept("in", "DiceValue", (message) => {
  const { value } = message.values;
  if (value < 1 || value > 6) return;
  counts[value - 1]++;
  const total = counts.reduce((sum, count) => sum + count, 0);
  log(\`A \${value}.\`, counts.map((count, at) => \`\${at + 1}: \${count}\`).join("  "), \`(\${total} thrown)\`);
});

log("Throw a dice");
`],
  ["Listen for a word", `// Shows a note when somebody says one of these words.
const words = ["pizza", "music"];

on("message", ({ user, text }) => {
  if (!user || user.id === game.me.id) return;
  const said = text.toLowerCase();
  if (!words.some((word) => said.includes(word))) return;
  ui.toast(\`\${user.name}: \${text}\`);
  log(user.name, "said", text);
});
`],
];

const scripts = ext.list("scripts", { persist: true });
const find = (id) => scripts.find((script) => script.id === id) ?? null;
const freeName = (name) => {
  const wanted = String(name ?? "").trim().slice(0, NAME) || "Script";
  const taken = new Set(scripts.map((script) => script.name));
  if (!taken.has(wanted)) return wanted;
  const base = wanted.replace(/ \d+$/, "");
  let at = 2;
  while (taken.has(`${base} ${at}`)) at++;
  return `${base} ${at}`;
};
// Code from somewhere else is not trusted: it never starts by itself and is asked about before its first run.
const add = ({ name, code = "", trusted = false }) => {
  const id = Math.max(0, ext.storage.get("last", 0), ...scripts.map((script) => script.id)) + 1;
  ext.storage.set("last", id);
  scripts.push({ id, name: freeName(name), code, draft: null, trusted, auto: false, at: Date.now() });
  return find(id);
};
const update = (id, changes) => scripts.update((script) => script.id === id, changes);
const textOf = (script) => script.draft ?? script.code;
const save = (id) => {
  const script = find(id);
  if (script && script.draft !== null) update(id, { code: script.draft, draft: null, at: Date.now() });
};
const write = (id, text) => update(id, (script) => ({ draft: text === script.code ? null : text }));
const doubt = (id) => update(id, { trusted: false, auto: false });
const copy = (id) => {
  const { name, trusted } = find(id);
  return add({ name, code: textOf(find(id)), trusted });
};
const drop = (id) => {
  scripts.remove((script) => script.id === id);
  ext.storage.remove(`kept:${id}`);
};

const toText = (list) =>
  list.map((script) => `// === script: ${script.name} ===\n${textOf(script).split("\n").map((line) => (HEAD.test(line) ? ` ${line}` : line)).join("\n").trimEnd()}\n`).join("\n");
const fromText = (text) => {
  const found = [];
  for (const line of String(text).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const name = HEAD.exec(line)?.[1];
    if (name !== undefined) found.push({ name, lines: [] });
    else if (found.length) found.at(-1).lines.push(line);
    else if (line.trim()) found.push({ name: "Imported", lines: [line] });
  }
  return found.map(({ name, lines }) => ({ name, code: `${lines.join("\n").trim()}\n` })).filter(({ code }) => code.trim());
};
const take = (text) => fromText(text).map(add);

if (!ext.storage.get("last", 0)) for (const [name, code] of EXAMPLES) add({ name, code, trusted: true });

ext.parts = { ...ext.parts, scripts, find, add, update, textOf, save, write, doubt, copy, drop, toText, fromText, take, NAME };
