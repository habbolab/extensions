import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const check = process.argv.includes("--check");
const problems = [];

const current = existsSync("index.json") ? readFileSync("index.json", "utf8") : "";
const listed = current ? JSON.parse(current).extensions : [];

function entry(id) {
  const dir = `extensions/${id}/`;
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
  if (!meta.name) problems.push(`${dir}extension.json has no name`);
  if (!meta.files?.length) problems.push(`${dir}extension.json lists no files`);
  if (meta.icon && !/^https?:/.test(meta.icon) && !existsSync(dir + meta.icon)) problems.push(`${dir}${meta.icon} is missing`);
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

  const icon = !meta.icon ? undefined : /^https?:/.test(meta.icon) ? meta.icon : dir + meta.icon;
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
    uses: meta.uses,
    source: dir,
    reviewed: meta.reviewed !== false,
    icon,
    color: meta.color,
    homepage: meta.homepage,
    ...(screenshots.length ? { screenshots } : {}),
  };
}

const folders = readdirSync("extensions", { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
const built = new Map(folders.map((id) => [id, entry(id)]));

// Entries that point outside this repository stay as they are.
const extensions = [];
for (const item of listed) {
  if (!item.source.startsWith("extensions/")) extensions.push(item);
  else if (built.get(item.id)) extensions.push(built.get(item.id));
}
for (const id of folders.sort()) {
  if (built.get(id) && !listed.some((item) => item.id === id)) extensions.push(built.get(id));
}

const text = JSON.stringify({ format: 1, extensions }, null, 1) + "\n";

if (check) {
  if (text !== current) problems.push("index.json is out of date, run node build.mjs");
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`index.json is up to date (${extensions.length} extensions)`);
} else {
  writeFileSync("index.json", text);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`wrote index.json (${extensions.length} extensions)`);
}
