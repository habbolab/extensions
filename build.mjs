import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const check = process.argv.includes("--check");
const problems = [];
const USES = ["packets", "send", "game", "storage", "client"];
const ID = /^[a-z0-9][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const CLIENT = /^>=\d{4}\.\d{2}\.\d{2}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SOURCE = /^(github:[\w.-]+\/[\w.-]+(\/[^\s]*)?|https:\/\/\S+)$/;
const ICON_MAX = 64;

const current = existsSync("index.json") ? readFileSync("index.json", "utf8") : "";
const listed = current ? JSON.parse(current).extensions : [];
const reviewed = existsSync("reviewed.json") ? JSON.parse(readFileSync("reviewed.json", "utf8")) : {};

function common(where, meta) {
  if (!meta.name) problems.push(`${where} has no name`);
  if (!VERSION.test(meta.version ?? "")) problems.push(`${where} has no version like 1.0.0`);
  if (meta.client !== undefined && !CLIENT.test(meta.client)) problems.push(`${where} client is not like ">=2026.12.19"`);
  if (meta.uses !== undefined && !Array.isArray(meta.uses)) problems.push(`${where} uses is not a list`);
  for (const use of Array.isArray(meta.uses) ? meta.uses : []) {
    if (!USES.includes(use)) problems.push(`${where} uses "${use}", which is not one of ${USES.join(", ")}`);
  }
}

function iconSize(file) {
  const bytes = readFileSync(file);
  if (bytes.length < 24 || bytes.toString("latin1", 12, 16) !== "IHDR") return null;
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function entry(folder) {
  const dir = `extensions/${folder}/`;
  if (!ID.test(folder)) problems.push(`${dir} is not a valid folder name (lowercase letters, digits and -)`);
  for (const name of ["extension.json", "README.md", "icon.png"]) {
    if (!existsSync(dir + name)) problems.push(`${dir}${name} is missing`);
  }
  if (!existsSync(dir + "extension.json")) return null;

  let meta;
  try {
    meta = JSON.parse(readFileSync(dir + "extension.json", "utf8"));
  } catch (error) {
    problems.push(`${dir}extension.json is not valid JSON: ${error.message}`);
    return null;
  }
  common(`${dir}extension.json`, meta);
  const id = meta.id ?? folder;
  if (!ID.test(id)) problems.push(`${dir}extension.json has the id "${id}", which is not lowercase letters, digits and -`);
  if (!meta.files?.length) problems.push(`${dir}extension.json lists no files`);
  const iconFile = meta.icon ?? "icon.png";
  const remoteIcon = /^https?:/.test(iconFile);
  if (!remoteIcon && !existsSync(dir + iconFile)) {
    if (meta.icon) problems.push(`${dir}${iconFile} is missing`);
  } else if (!remoteIcon && iconFile.endsWith(".png")) {
    const size = iconSize(dir + iconFile);
    if (!size) problems.push(`${dir}${iconFile} is not a PNG`);
    else if (size[0] > ICON_MAX || size[1] > ICON_MAX) problems.push(`${dir}${iconFile} is ${size[0]} by ${size[1]}, at most ${ICON_MAX} by ${ICON_MAX}`);
  }
  for (const file of meta.files ?? []) {
    if (!existsSync(dir + file)) {
      problems.push(`${dir}${file} is missing`);
      continue;
    }
    try {
      execFileSync(process.execPath, ["--check", dir + file], { stdio: "pipe" });
    } catch (error) {
      problems.push(`${dir}${file} does not parse:\n${error.stderr}`);
    }
  }

  for (const file of meta.layouts ?? []) {
    if (!existsSync(dir + file)) problems.push(`${dir}${file} is missing`);
  }

  const icon = remoteIcon ? iconFile : existsSync(dir + iconFile) ? dir + iconFile : undefined;
  const screenshots = (meta.screenshots ?? []).map((file) => {
    if (!existsSync(dir + file)) problems.push(`${dir}${file} is missing`);
    return dir + file;
  });
  return {
    id,
    name: meta.name,
    description: meta.description,
    author: meta.author,
    version: meta.version,
    client: meta.client,
    uses: meta.uses,
    source: dir,
    reviewed: meta.reviewed !== false,
    icon,
    color: meta.color,
    homepage: meta.homepage,
    ...(screenshots.length ? { screenshots } : {}),
  };
}

function external(item, at) {
  const where = `index.json entry ${item?.id ? `"${item.id}"` : at}`;
  if (!item || typeof item != "object") {
    problems.push(`${where} is not an object`);
    return null;
  }
  if (!ID.test(item.id ?? "")) problems.push(`${where} has no valid id (lowercase letters, digits and -)`);
  common(where, item);
  if (!SOURCE.test(item.source ?? "")) problems.push(`${where} has no valid source (github:owner/repo or an https address)`);
  if (item.commit !== undefined && !COMMIT.test(item.commit)) problems.push(`${where} commit is not a full 40 character hash`);
  const trusted = Boolean(item.commit) && reviewed[item.id] === item.commit;
  return { ...item, reviewed: trusted };
}

const folders = readdirSync("extensions", { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
const built = new Map(folders.map((folder) => [folder, entry(folder)]));
const builtIds = new Set([...built.values()].filter(Boolean).map((item) => item.id));
const folderOf = (source) => /^extensions\/([^/]+)\/$/.exec(source)?.[1];

// Entries that point outside this repository stay as they are, apart from reviewed.
const extensions = [];
const seen = new Set();
const taken = new Set();
const add = (item) => {
  taken.add(item);
  if (seen.has(item.id)) problems.push(`index.json has the id "${item.id}" more than once`);
  else if (!built.has(folderOf(item.source)) && builtIds.has(item.id)) problems.push(`index.json entry "${item.id}" has the same id as an extension in extensions/`);
  seen.add(item.id);
  extensions.push(item);
};
listed.forEach((item, at) => {
  if (typeof item?.source == "string" && item.source.startsWith("extensions/")) {
    const found = built.get(folderOf(item.source));
    if (found && !taken.has(found)) add(found);
  } else {
    const checked = external(item, at);
    if (checked) add(checked);
  }
});
for (const folder of folders.sort()) {
  const found = built.get(folder);
  if (found && !taken.has(found)) add(found);
}

const text = JSON.stringify({ format: 1, extensions }, null, 1) + "\n";

if (check && text !== current) problems.push("index.json is out of date, run node build.mjs");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (check) console.log(`index.json is up to date (${extensions.length} extensions)`);
else {
  writeFileSync("index.json", text);
  console.log(`wrote index.json (${extensions.length} extensions)`);
}
