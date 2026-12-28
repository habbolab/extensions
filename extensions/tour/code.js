const ext = oc.extension();

// A tour as a short code: "tour1." and, deflated and in base64url, [room, [[x * 10, y * 10, zoom, text], ...]].
// What comes from somebody else is taken only when every part of it is exactly as expected.
const HEAD = "tour1.";
const SPOTS = 20;
const TEXT = 120;
const CODE = 4000;
const BYTES = 8000;
const FAR = 1280;
const ZOOMS = [50, 100, 200];
// Control and direction characters, and what the client would take for the name of a text of its own.
const BAD = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|\$\{/g;

const clean = (text) => String(text ?? "").replace(BAD, "").slice(0, TEXT);
const whole = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;

async function through(bytes, stream, most) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    // A few bytes can unpack into very many.
    if (size > most) {
      reader.cancel().catch(() => {});
      throw new Error("too large");
    }
    parts.push(part.value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

async function encode(room, spots) {
  const data = [room, spots.map(({ x, y, zoom, text }) => [Math.round(x * 10), Math.round(y * 10), ZOOMS.indexOf(zoom), clean(text)])];
  const bytes = await through(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream("deflate-raw"), BYTES);
  const code = HEAD + btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  if (code.length > CODE) throw new Error("This tour has too much text for a code");
  return code;
}

function read(data) {
  if (!Array.isArray(data) || data.length !== 2 || !whole(data[0], 1, 2 ** 31 - 1)) return null;
  const [room, list] = data;
  if (!Array.isArray(list) || !list.length || list.length > SPOTS) return null;
  const fine = (spot) =>
    Array.isArray(spot) && spot.length === 4 && whole(spot[0], -FAR, FAR) && whole(spot[1], -FAR, FAR) && whole(spot[2], 0, ZOOMS.length - 1) &&
    typeof spot[3] === "string" && spot[3] === clean(spot[3]);
  if (!list.every(fine)) return null;
  return { room, spots: list.map(([x, y, zoom, text]) => ({ x: x / 10, y: y / 10, zoom: ZOOMS[zoom], text })) };
}

async function decode(code) {
  const text = String(code ?? "").trim();
  const bad = new Error("This is not a tour code");
  if (text.length > CODE || !text.startsWith(HEAD) || !/^[A-Za-z0-9_-]+$/.test(text.slice(HEAD.length))) throw bad;
  let tour = null;
  try {
    const raw = atob(text.slice(HEAD.length).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = await through(Uint8Array.from(raw, (char) => char.charCodeAt(0)), new DecompressionStream("deflate-raw"), BYTES);
    tour = read(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch {
    throw bad;
  }
  if (!tour) throw bad;
  return tour;
}

ext.parts = { ...ext.parts, SPOTS, TEXT, CODE, ZOOMS, clean, encode, decode };
