const ext = oc.extension();

const PARTS = [["title", "Title bars"], ["button", "Buttons"], ["body", "Windows"]];
// Title bars have white writing, the rest dark writing.
const LIMITS = { title: [0, 0.55], button: [0.5, 1], body: [0.7, 1] };
const SWATCHES = {
  title: ["#418db0", "#3d7a4a", "#6b4a9c", "#b0446e", "#b5472f", "#a86f12", "#2f7d7a", "#4a5568", "#2b2f3a", "#7a4a32"],
  button: ["#ffffff", "#bfe0ff", "#c9f0c2", "#e3d0ff", "#ffcbe0", "#ffd0b8", "#ffe9a6", "#bfeee6", "#d5dbe4", "#e8d3c0"],
  body: ["#ffffff", "#e2f0ff", "#e4f6df", "#efe6ff", "#ffe3ef", "#ffe8da", "#fff3cc", "#dcf5f1", "#dde2ea", "#f2e6da"],
};
const theme = (id, name, title, button, body) => ({ id, name, title, button, body });
const PRESETS = [
  theme("", "Hotel", "#418db0", "#ffffff", "#ffffff"),
  theme("forest", "Forest", "#3d7a4a", "#c9f0c2", "#e4f6df"),
  theme("grape", "Grape", "#6b4a9c", "#e3d0ff", "#efe6ff"),
  theme("rose", "Rose", "#b0446e", "#ffcbe0", "#ffe3ef"),
  theme("sunset", "Sunset", "#b5472f", "#ffd0b8", "#fff3cc"),
  theme("lagoon", "Lagoon", "#2f7d7a", "#bfeee6", "#dcf5f1"),
  theme("graphite", "Graphite", "#2b2f3a", "#d5dbe4", "#dde2ea"),
  theme("cocoa", "Cocoa", "#7a4a32", "#e8d3c0", "#f2e6da"),
];

// "#rrggbb" or "rgb" as a number, or null.
function parse(text) {
  const found = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text ?? "").trim())?.[1];
  return found ? parseInt(found.length === 3 ? [...found].map((c) => c + c).join("") : found, 16) : null;
}
const hex = (rgb) => `#${(rgb & 0xffffff).toString(16).padStart(6, "0")}`;
const channels = (rgb) => [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
const light = (rgb) => channels(rgb).reduce((sum, value, at) => sum + value * [0.2126, 0.7152, 0.0722][at], 0) / 255;
const mix = (rgb, toward, share) => channels(rgb).reduce((out, value, at) => (out << 8) | Math.round(value + (channels(toward)[at] - value) * share), 0);

// The colour asked for, made lighter or darker until the writing on it can be read.
function readable(part, rgb) {
  const [low, high] = LIMITS[part];
  let found = rgb;
  for (let step = 0; step < 20 && light(found) > high; step++) found = mix(found, 0, 0.1);
  for (let step = 0; step < 30 && light(found) < low; step++) found = mix(found, 0xffffff, 0.1);
  return found;
}

ext.parts = { ...ext.parts, PARTS, SWATCHES, PRESETS, parse, hex, mix, readable };
