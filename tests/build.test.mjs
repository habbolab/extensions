import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, copyFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build, safePath, pngSize } from "../build.mjs";

const COMMIT = "a".repeat(40);
const roots = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

const png = (width = 32, height = 32) => {
  const bytes = Buffer.alloc(33);
  Buffer.from("\x89PNG\r\n\x1a\n", "latin1").copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};
const meta = (changes = {}) => ({ name: "Thing", description: "Does a thing.", author: "you", version: "1.0.0", files: ["main.js"], ...changes });

function repo({ folders = { thing: {} }, index, reviewed } = {}) {
  const root = mkdtempSync(join(tmpdir(), "store-"));
  roots.push(root);
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  for (const [folder, { json = meta(), files = {} }] of Object.entries(folders)) {
    const all = { "extension.json": typeof json == "string" ? json : JSON.stringify(json), "README.md": "# Thing\n", "icon.png": png(), "main.js": "oc.extension();\n", ...files };
    for (const [name, content] of Object.entries(all)) if (content != null) write(`extensions/${folder}/${name}`, content);
  }
  if (index !== undefined) write("index.json", typeof index == "string" ? index : JSON.stringify({ format: 1, extensions: index }));
  if (reviewed !== undefined) write("reviewed.json", typeof reviewed == "string" ? reviewed : JSON.stringify(reviewed));
  return root;
}
const problems = (options) => build(repo(options)).problems;
const one = (options, pattern) => {
  const found = problems(options);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0], pattern);
};
const has = (options, pattern) => {
  const found = problems(options);
  assert.ok(found.some((problem) => pattern.test(problem)), found.join("\n"));
};
const BIG = 256 * 1024 + 1;
const external = (changes = {}) => ({ id: "far", ...meta(), files: undefined, source: "github:you/far", ...changes });

test("a valid folder builds an entry", () => {
  const result = build(repo({ folders: { thing: { json: meta({ client: ">=2026.12.19", color: "#377998", screenshots: ["shot.png"] }), files: { "shot.png": png(600, 400) } } } }));
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.extensions, [
    {
      id: "thing", name: "Thing", description: "Does a thing.", author: "you", version: "1.0.0", client: ">=2026.12.19", uses: undefined,
      source: "extensions/thing/", reviewed: true, icon: "extensions/thing/icon.png", color: "#377998", homepage: undefined, screenshots: ["extensions/thing/shot.png"],
    },
  ]);
  assert.equal(result.text, JSON.stringify({ format: 1, extensions: result.extensions }, null, 1) + "\n");
});

test("ids and folder names are lowercase letters, digits and -", () => {
  one({ folders: { Thing: { json: meta({ id: "thing" }) } } }, /extensions\/Thing\/ is not a valid folder name/);
  one({ folders: { thing: { json: meta({ id: "my_thing" }) } } }, /has the id "my_thing"/);
  one({ index: [external({ id: "-far" })] }, /index.json entry "-far" has no valid id/);
});

test("client is >= and a date like the build names", () => {
  for (const client of ["2026.12.19", ">=2026.12", ">=26.12.19", ">= 2026.12.19", "^2026.12.19"]) one({ folders: { thing: { json: meta({ client }) } } }, /client is not like/);
  assert.deepEqual(problems({ folders: { thing: { json: meta({ client: ">=2027.01.02" }) } } }), []);
});

test("ids appear once across folders and index.json", () => {
  one({ folders: { one: { json: meta({ id: "same" }) }, two: { json: meta({ id: "same" }) } } }, /has the id "same" more than once/);
  has({ index: [external({ id: "thing" })] }, /entry "thing" has the same id as an extension in extensions\//);
  one({ folders: {}, index: [external(), external()] }, /has the id "far" more than once/);
});

test("external sources are github or https, with a full commit", () => {
  for (const source of ["http://example.com/far/", "gitlab:you/far", "github:you", "../far", undefined]) one({ folders: {}, index: [external({ source })] }, /has no valid source/);
  for (const source of ["github:you/far", "github:you/far/sub/dir", "https://example.com/far/"]) assert.deepEqual(problems({ folders: {}, index: [external({ source })] }), []);
  one({ folders: {}, index: [external({ commit: "abc123" })] }, /commit is not a full 40 character hash/);
});

test("external entries need https icons and homepages and the usual fields", () => {
  one({ folders: {}, index: [external({ icon: "icon.png" })] }, /icon is not an https address/);
  one({ folders: {}, index: [external({ homepage: "http://example.com" })] }, /homepage is not an https address/);
  one({ folders: {}, index: [external({ color: "blue" })] }, /color is not like/);
  one({ folders: {}, index: [external({ author: "" })] }, /has no author/);
  one({ folders: {}, index: [external({ uses: ["network"] })] }, /uses "network"/);
});

test("reviewed comes from reviewed.json and the pinned commit", () => {
  const reviewedOf = (item, reviewed) => build(repo({ folders: {}, index: [item], reviewed })).extensions[0].reviewed;
  assert.equal(reviewedOf(external({ reviewed: true }), {}), false);
  assert.equal(reviewedOf(external({ reviewed: true, commit: COMMIT }), { far: "b".repeat(40) }), false);
  assert.equal(reviewedOf(external({ commit: COMMIT }), { far: COMMIT }), true);
  assert.equal(reviewedOf(external({ reviewed: true }), { far: undefined }), false);
  assert.equal(build(repo({ folders: { thing: { json: meta({ reviewed: false }) } } })).extensions[0].reviewed, false);
  one({ folders: { thing: { json: meta({ reviewed: "yes" }) } } }, /reviewed is not true or false/);
});

test("paths stay inside the folder", () => {
  for (const path of ["../other/main.js", "/main.js", "a/../../main.js", "C:/main.js", "a\\main.js", "./main.js", ""]) {
    assert.equal(safePath(path), false, path);
    has({ folders: { thing: { json: meta({ files: ["main.js", path] }) } } }, /not a path inside the folder/);
  }
  assert.equal(safePath("windows/main.xml"), true);
  one({ folders: { thing: { json: meta({ icon: "../icon.png" }) } } }, /icon is not a path inside the folder/);
  one({ folders: { thing: { json: meta({ icon: "http://example.com/icon.png" }) } } }, /icon is not a path inside the folder or an https address/);
  assert.deepEqual(problems({ folders: { thing: { json: meta({ icon: "https://example.com/icon.png" }) } } }), []);
});

test("files, icons, screenshots and layouts are checked", () => {
  one({ folders: { thing: { json: meta({ files: [] }) } } }, /lists no files/);
  one({ folders: { thing: { files: { "main.js": "let =" } } } }, /main.js does not parse/);
  one({ folders: { thing: { files: { "README.md": null } } } }, /README.md is missing/);
  one({ folders: { thing: { files: { "icon.png": png(65, 10) } } } }, /is 65 by 10, at most 64 by 64/);
  one({ folders: { thing: { files: { "icon.png": "not a png" } } } }, /icon.png is not a PNG/);
  const shots = ["a.png", "b.png", "c.png", "d.png"];
  one({ folders: { thing: { json: meta({ screenshots: shots }), files: Object.fromEntries(shots.map((name) => [name, png()])) } } }, /lists 4 screenshots, at most 3/);
  one({ folders: { thing: { json: meta({ screenshots: ["shot.jpg"] }), files: { "shot.jpg": "jpeg" } } } }, /shot.jpg is not a PNG/);
  one({ folders: { thing: { json: meta({ screenshots: ["gone.png"] }) } } }, /gone.png is missing/);
  one({ folders: { thing: { json: meta({ layouts: ["w.xml"] }), files: { "w.xml": "hello" } } } }, /w.xml is not layout XML/);
  assert.deepEqual(problems({ folders: { thing: { json: meta({ layouts: ["w/main.xml"] }), files: { "w/main.xml": '<?xml version="1.0"?>\n<layout/>' } } } }), []);
  one({ folders: { thing: { json: meta({ screenshots: ["big.png"] }), files: { "big.png": Buffer.concat([png(), Buffer.alloc(BIG)]) } } } }, /big.png is 257 KB, at most 256 KB/);
  one({ folders: { thing: { json: meta({ images: ["pic.gif"] }), files: { "pic.gif": "GIF89a" } } } }, /pic.gif is not a PNG/);
  assert.deepEqual(problems({ folders: { thing: { json: meta({ images: ["pic.png"] }), files: { "pic.png": png() } } } }), []);
  const many = Array.from({ length: 33 }, (_, at) => `w${at}.xml`);
  one({ folders: { thing: { json: meta({ layouts: many }), files: Object.fromEntries(many.map((name) => [name, "<layout/>"])) } } }, /lists 33 layouts, at most 32/);
  one({ folders: { thing: { json: meta({ layouts: ["big.xml"] }), files: { "big.xml": Buffer.concat([Buffer.from("<layout>"), Buffer.alloc(BIG, 32)]) } } } }, /big.xml is over 256 KB/);
  one({ folders: { thing: { json: "{ nope" } } }, /extension.json is not valid JSON/);
  one({ folders: { thing: { json: meta({ settings: [{ label: "On" }] }) } } }, /settings is not a list of fields with a key/);
});

test("--check fails on a stale index.json and passes on the real store", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const result = build(root);
  assert.deepEqual(result.problems, []);
  assert.equal(result.text, result.current);
  assert.match(execFileSync(process.execPath, [join(root, "build.mjs"), "--check"], { cwd: tmpdir(), encoding: "utf8" }), /index.json is up to date/);
  const stale = repo({ index: [] });
  copyFileSync(join(root, "build.mjs"), join(stale, "build.mjs"));
  const run = spawnSync(process.execPath, [join(stale, "build.mjs"), "--check"], { cwd: tmpdir(), encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /index.json is out of date/);
});

test("a broken index.json or reviewed.json is reported", () => {
  one({ index: "{ nope" }, /index.json is not valid/);
  one({ index: '{"extensions": {}}' }, /index.json is not valid: extensions is not a list/);
  one({ reviewed: "{ nope" }, /reviewed.json is not valid JSON/);
  for (const reviewed of ["null", "[]", "7"]) one({ folders: {}, index: [external({ commit: COMMIT })], reviewed }, /reviewed.json is not an object/);
});

test("pngSize reads the IHDR header", () => {
  assert.deepEqual(pngSize(png(12, 34)), [12, 34]);
  assert.equal(pngSize(Buffer.from("GIF89a and then some more bytes")), null);
});

test("every copy of a shared script is kept the same, and listed once", () => {
  const root = new URL("../", import.meta.url);
  const text = readFileSync(new URL("shared/extensions.json", root), "utf8");
  const listed = JSON.parse(text);
  assert.equal(text.match(/^ "[^"]+":/gm).length, Object.keys(listed).length);
  const shared = readdirSync(new URL("shared/", root)).filter((name) => name.endsWith(".js"));
  for (const folder of readdirSync(new URL("extensions/", root))) {
    for (const name of shared) {
      const copy = new URL(`extensions/${folder}/${name}`, root);
      if (!existsSync(copy) || readFileSync(copy, "utf8") !== readFileSync(new URL(`shared/${name}`, root), "utf8")) continue;
      assert.ok(listed[folder]?.includes(name), `${folder}/${name}`);
    }
  }
});
