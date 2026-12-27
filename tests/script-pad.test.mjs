import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const start = () => load(["script-pad/scripts.js", "script-pad/colours.js"]).ext.parts;

test("scripts come back from their text as they were", () => {
  const { toText, fromText } = start();
  const list = [
    { name: "One", code: 'log("a");\n\nlog("b");\n', draft: null },
    { name: "Two = 2", code: "// === script: no ===\nlog(2);\n", draft: null },
  ];
  assert.deepEqual(plain(fromText(toText(list))), [
    { name: "One", code: 'log("a");\n\nlog("b");\n' },
    { name: "Two = 2", code: "// === script: no ===\nlog(2);\n" },
  ]);
  assert.deepEqual(plain(fromText("\n\nlog(1);\r\nlog(2);")), [{ name: "Imported", code: "log(1);\nlog(2);\n" }]);
  assert.deepEqual(plain(fromText("  \n")), []);
});

test("what is imported is not trusted and does not start by itself", () => {
  const { take, scripts, find, doubt, update, copy } = start();
  const [script] = take("log(1);");
  assert.equal(script.trusted, false);
  assert.equal(script.auto, false);
  assert.equal(copy(script.id).trusted, false);
  const mine = scripts[0];
  assert.equal(mine.trusted, true);
  update(mine.id, { auto: true });
  doubt(mine.id);
  assert.deepEqual([find(mine.id).trusted, find(mine.id).auto], [false, false]);
});

test("typing is kept apart from what is saved", () => {
  const { add, write, save, find, textOf } = start();
  const { id } = add({ name: "New script", code: "a", trusted: true });
  write(id, "ab");
  assert.deepEqual([find(id).code, textOf(find(id))], ["a", "ab"]);
  save(id);
  assert.deepEqual([find(id).code, find(id).draft], ["ab", null]);
  write(id, "abc");
  write(id, "ab");
  assert.equal(find(id).draft, null);
  assert.equal(add({ name: "New script" }).name, "New script 2");
});

test("the coloured pieces are the code again", () => {
  const { pieces, scripts } = start();
  const kinds = (code) => plain(pieces(code)).filter(([kind]) => kind !== "space" && kind !== "mark");
  const tricky = [
    "a / b / c; x = /[/\"]+/g.test(y)", "`a ${b ? `c ${'}'}` : \"`\"} d` + 1", "'open", "`open ${", "/* open", "a.new; [...new Set()]", "1_000n + .5e3 + 0xff", "é = 'ü' // ✓", "return /x/", "(a) / 2 / b", "\\ # @",
  ];
  for (const code of [...tricky, ...scripts.map((script) => script.code)]) assert.equal(pieces(code).map(([, text]) => text).join(""), code);
  assert.deepEqual(kinds("a / b / c"), []);
  assert.deepEqual(kinds('x = /[/"]+/g; "s"'), [["string", '/[/"]+/g'], ["string", '"s"']]);
  assert.deepEqual(kinds("`a ${b ? `c ${'}'}` : \"`\"} d` + 1"), [["string", "`a ${b ? `c ${'}'}` : \"`\"} d`"], ["number", "1"]]);
  assert.deepEqual(kinds("a.new; [...new Set()]"), [["keyword", "new"]]);
  assert.deepEqual(kinds("(a) / 2 / b"), [["number", "2"]]);
});
