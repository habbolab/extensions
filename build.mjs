import { readFileSync, writeFileSync, readdirSync, existsSync, statSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const USES = ["packets", "send", "game", "storage", "client"];
const ID = /^[a-z0-9][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const CLIENT = /^>=\d{4}\.\d{2}\.\d{2}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SOURCE = /^(github:[\w.-]+\/[\w.-]+(\/[^\s]*)?|https:\/\/\S+)$/;
const HTTPS = /^https:\/\/\S+$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const XML = /^\s*(<\?xml[^>]*\?>\s*)?</;
const PNG = "\x89PNG\r\n\x1a\n";
const ICON_MAX = 64;
const FILE_BYTES = 256 * 1024;
const MAX_SCREENSHOTS = 3;
const MAX_LAYOUTS = 32;

export const safePath = (path) =>
  typeof path == "string" && path !== "" && !/^[/\\]|\\|:/.test(path) && path.split("/").every((part) => part && part !== "." && part !== "..");

export function pngSize(bytes) {
  if (bytes.length < 24 || bytes.toString("latin1", 0, 8) !== PNG || bytes.toString("latin1", 12, 16) !== "IHDR") return null;
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

export function build(root = ROOT) {
  const at = (path) => join(root, path);
  const problems = [];
  const read = (path) => (existsSync(at(path)) ? readFileSync(at(path), "utf8") : "");
  const current = read("index.json");
  let listed = [];
  try {
    listed = current ? JSON.parse(current).extensions : [];
    if (!Array.isArray(listed)) throw new Error("extensions is not a list");
  } catch (error) {
    problems.push(`index.json is not valid: ${error.message}`);
    listed = [];
  }
  let reviewed = {};
  try {
    reviewed = JSON.parse(read("reviewed.json") || "{}");
  } catch (error) {
    problems.push(`reviewed.json is not valid JSON: ${error.message}`);
  }
  if (!reviewed || typeof reviewed != "object" || Array.isArray(reviewed)) {
    problems.push("reviewed.json is not an object");
    reviewed = {};
  }

  const text = (where, meta, key) => {
    if (typeof meta[key] != "string" || !meta[key].trim()) problems.push(`${where} has no ${key}`);
  };
  function common(where, meta) {
    for (const key of ["name", "description", "author"]) text(where, meta, key);
    if (!VERSION.test(meta.version ?? "")) problems.push(`${where} has no version like 1.0.0`);
    if (meta.client !== undefined && !CLIENT.test(meta.client)) problems.push(`${where} client is not like ">=2026.12.19"`);
    if (meta.color !== undefined && !COLOR.test(meta.color)) problems.push(`${where} color is not like "#377998"`);
    if (meta.homepage !== undefined && !HTTPS.test(meta.homepage)) problems.push(`${where} homepage is not an https address`);
    if (meta.uses !== undefined && !Array.isArray(meta.uses)) problems.push(`${where} uses is not a list`);
    for (const use of Array.isArray(meta.uses) ? meta.uses : []) {
      if (!USES.includes(use)) problems.push(`${where} uses "${use}", which is not one of ${USES.join(", ")}`);
    }
  }

  const list = (where, meta, key) => {
    const value = meta[key] ?? [];
    if (!Array.isArray(value)) {
      problems.push(`${where} ${key} is not a list`);
      return [];
    }
    return value.filter((path) => {
      if (safePath(path)) return true;
      problems.push(`${where} ${key} has ${JSON.stringify(path)}, which is not a path inside the folder`);
      return false;
    });
  };
  const png = (file, { icon = false } = {}) => {
    const bytes = readFileSync(at(file));
    const size = pngSize(bytes);
    if (!size) return problems.push(`${file} is not a PNG`);
    if (bytes.length > FILE_BYTES) problems.push(`${file} is ${Math.ceil(bytes.length / 1024)} KB, at most ${FILE_BYTES / 1024} KB`);
    if (icon && (size[0] > ICON_MAX || size[1] > ICON_MAX)) problems.push(`${file} is ${size[0]} by ${size[1]}, at most ${ICON_MAX} by ${ICON_MAX}`);
  };
  const exists = (file) => existsSync(at(file)) || (problems.push(`${file} is missing`), false);

  function entry(folder) {
    const dir = `extensions/${folder}/`;
    if (!ID.test(folder)) problems.push(`${dir} is not a valid folder name (lowercase letters, digits and -)`);
    for (const name of ["extension.json", "icon.png"]) exists(dir + name);
    if (!existsSync(at(dir + "extension.json"))) return null;

    let meta;
    try {
      meta = JSON.parse(readFileSync(at(dir + "extension.json"), "utf8"));
      if (!meta || typeof meta != "object" || Array.isArray(meta)) throw new Error("it is not an object");
    } catch (error) {
      problems.push(`${dir}extension.json is not valid JSON: ${error.message}`);
      return null;
    }
    const where = `${dir}extension.json`;
    common(where, meta);
    const id = meta.id ?? folder;
    if (!ID.test(id)) problems.push(`${where} has the id "${id}", which is not lowercase letters, digits and -`);
    if (meta.reviewed !== undefined && typeof meta.reviewed != "boolean") problems.push(`${where} reviewed is not true or false`);
    if (meta.settings !== undefined && !(Array.isArray(meta.settings) && meta.settings.every((field) => typeof field?.key == "string" && field.key)))
      problems.push(`${where} settings is not a list of fields with a key`);

    const readme = meta.readme ?? "README.md";
    if (!safePath(readme)) problems.push(`${where} readme is not a path inside the folder`);
    else exists(dir + readme);

    const iconFile = meta.icon ?? "icon.png";
    const remoteIcon = HTTPS.test(iconFile);
    if (!remoteIcon && !safePath(iconFile)) problems.push(`${where} icon is not a path inside the folder or an https address`);
    else if (!remoteIcon && existsSync(at(dir + iconFile))) png(dir + iconFile, { icon: true });
    else if (!remoteIcon && meta.icon) problems.push(`${dir}${iconFile} is missing`);

    const files = list(where, meta, "files");
    if (!files.length) problems.push(`${where} lists no files`);
    for (const file of files) {
      if (!exists(dir + file)) continue;
      try {
        execFileSync(process.execPath, ["--check", at(dir + file)], { stdio: "pipe" });
      } catch (error) {
        problems.push(`${dir}${file} does not parse:\n${error.stderr}`);
      }
    }

    const layouts = list(where, meta, "layouts");
    if (layouts.length > MAX_LAYOUTS) problems.push(`${where} lists ${layouts.length} layouts, at most ${MAX_LAYOUTS}`);
    for (const file of layouts) {
      if (!exists(dir + file)) continue;
      if (statSync(at(dir + file)).size > FILE_BYTES) problems.push(`${dir}${file} is over ${FILE_BYTES / 1024} KB`);
      else if (!XML.test(readFileSync(at(dir + file), "utf8"))) problems.push(`${dir}${file} is not layout XML`);
    }

    const screenshots = list(where, meta, "screenshots");
    if (screenshots.length > MAX_SCREENSHOTS) problems.push(`${where} lists ${screenshots.length} screenshots, at most ${MAX_SCREENSHOTS}`);
    for (const file of [...screenshots, ...list(where, meta, "images")]) if (exists(dir + file)) png(dir + file);

    const icon = remoteIcon ? iconFile : safePath(iconFile) && existsSync(at(dir + iconFile)) ? dir + iconFile : undefined;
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
      ...(screenshots.length ? { screenshots: screenshots.map((file) => dir + file) } : {}),
    };
  }

  function external(item, index) {
    const where = `index.json entry ${item?.id ? `"${item.id}"` : index}`;
    if (!item || typeof item != "object" || Array.isArray(item)) {
      problems.push(`${where} is not an object`);
      return null;
    }
    if (!ID.test(item.id ?? "")) problems.push(`${where} has no valid id (lowercase letters, digits and -)`);
    common(where, item);
    if (item.icon !== undefined && !HTTPS.test(item.icon)) problems.push(`${where} icon is not an https address`);
    if (!SOURCE.test(item.source ?? "")) problems.push(`${where} has no valid source (github:owner/repo or an https address)`);
    if (item.commit !== undefined && !COMMIT.test(item.commit)) problems.push(`${where} commit is not a full 40 character hash`);
    const trusted = Boolean(item.commit) && reviewed[item.id] === item.commit;
    return { ...item, reviewed: trusted };
  }

  const folders = existsSync(at("extensions"))
    ? readdirSync(at("extensions"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  const built = new Map(folders.map((folder) => [folder, entry(folder)]));
  const builtIds = new Set([...built.values()].filter(Boolean).map((item) => item.id));
  const folderOf = (source) => /^extensions\/([^/]+)\/$/.exec(source)?.[1];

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
  listed.forEach((item, index) => {
    if (typeof item?.source == "string" && item.source.startsWith("extensions/")) {
      const found = built.get(folderOf(item.source));
      if (found && !taken.has(found)) add(found);
    } else {
      const checked = external(item, index);
      if (checked) add(checked);
    }
  });
  for (const folder of folders.sort()) {
    const found = built.get(folder);
    if (found && !taken.has(found)) add(found);
  }

  return { problems, extensions, current, text: JSON.stringify({ format: 1, extensions }, null, 1) + "\n" };
}

// Scripts more extensions use are in shared/, and every one of those has a copy, as an extension is a folder on its own.
export function share(check = false, root = ROOT) {
  const file = join(root, "shared", "extensions.json");
  if (!existsSync(file)) return;
  const stale = [];
  for (const [folder, names] of Object.entries(JSON.parse(readFileSync(file, "utf8")))) {
    if (!existsSync(join(root, "extensions", folder))) continue;
    for (const name of names) {
      const source = readFileSync(join(root, "shared", name), "utf8");
      const copy = join(root, "extensions", folder, name);
      if (existsSync(copy) && readFileSync(copy, "utf8") === source) continue;
      if (check) stale.push(`extensions/${folder}/${name} is not the same as shared/${name}, run node build.mjs`);
      else writeFileSync(copy, source);
    }
  }
  if (stale.length) {
    console.error(stale.join("\n"));
    process.exit(1);
  }
}

function main() {
  const check = process.argv.includes("--check");
  share(check);
  const { problems, extensions, current, text } = build();
  if (check && text !== current) problems.push("index.json is out of date, run node build.mjs");
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  if (check) console.log(`index.json is up to date (${extensions.length} extensions)`);
  else {
    writeFileSync(join(ROOT, "index.json"), text);
    console.log(`wrote index.json (${extensions.length} extensions)`);
  }
}

const script = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : "";
if (script === fileURLToPath(import.meta.url)) main();
