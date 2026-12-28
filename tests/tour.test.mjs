import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { deflateRawSync } from "node:zlib";
import { load } from "./fake.mjs";

const parts = () => {
  const loaded = load([]);
  Object.assign(loaded.context, { Blob, CompressionStream, DecompressionStream, TextEncoder, TextDecoder, atob, btoa, Uint8Array });
  loaded.run("tour/code.js");
  return loaded.ext.parts;
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const pack = (text) => `tour1.${deflateRawSync(Buffer.from(text)).toString("base64url")}`;

test("a tour comes back from its code as it went in", async () => {
  const { encode, decode } = parts();
  const spots = [{ x: 3.44, y: -1, zoom: 200, text: "Hall, café" }, { x: 9, y: 2.5, zoom: 50, text: "" }];
  const code = await encode(42, spots);
  assert.match(code, /^tour1\.[\w-]+$/);
  assert.deepEqual(plain(await decode(`  ${code}\n`)), { room: 42, spots: [{ ...spots[0], x: 3.4 }, spots[1]] });
});

test("anything odd in a code is refused as a whole", async () => {
  const { decode } = parts();
  const spot = [1, 1, 1, "a"];
  const odd = [
    "", "hello", "tour1.", "tour1.!!!", "tour2.abc", `tour1.${"a".repeat(5000)}`,
    pack("not json"),
    pack(JSON.stringify({ room: 1 })),
    pack(JSON.stringify([0, [spot]])),
    pack(JSON.stringify([1, []])),
    pack(JSON.stringify([1, Array(21).fill(spot)])),
    pack(JSON.stringify([1, [spot], 1])),
    pack(JSON.stringify([1, [[1, 1, 1]]])),
    pack(JSON.stringify([1, [[1, 1, 7, "a"]]])),
    pack(JSON.stringify([1, [[1.5, 1, 1, "a"]]])),
    pack(JSON.stringify([1, [[99999, 1, 1, "a"]]])),
    pack(JSON.stringify([1, [[1, 1, 1, "a".repeat(121)]]])),
    pack(JSON.stringify([1, [[1, 1, 1, "${catalog.title}"]]])),
    pack(JSON.stringify([1, [[1, 1, 1, "two\nlines"]]])),
    pack(JSON.stringify([1, [[1, 1, 1, "\u202eturned"]]])),
    pack(" ".repeat(1_000_000)),
  ];
  for (const code of odd) await assert.rejects(decode(code), /not a tour code/, code.slice(0, 60));
});

test("typed text loses what a code may not have", () => {
  const { clean } = parts();
  assert.equal(clean("a\nb${c}\u200bd"), "abc}d");
  assert.equal(clean("x".repeat(200)).length, 120);
});
