const ext = oc.extension();

const between = (value, low, high) => Math.max(low, Math.min(high, value));
const channels = (colour) => [(colour >> 16) & 255, (colour >> 8) & 255, colour & 255];
const join = ([red, green, blue]) => (Math.round(red) << 16) | (Math.round(green) << 8) | Math.round(blue);
const toHex = (colour) => `#${colour.toString(16).padStart(6, "0")}`;
const toNumber = (hex) => parseInt(hex.slice(1), 16);

// "#abc", "aabbcc" and so on as "#aabbcc", or null.
const readHex = (text) => {
  const digits = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(text).trim())?.[1].toLowerCase();
  return digits ? `#${digits.length === 3 ? digits.replace(/./g, "$&$&") : digits}` : null;
};

function fromHsl({ h, s, l }) {
  const light = l / 100;
  const reach = (s / 100) * Math.min(light, 1 - light);
  const at = (step) => {
    const turn = (step + h / 30) % 12;
    return 255 * (light - reach * Math.max(-1, Math.min(turn - 3, 9 - turn, 1)));
  };
  return join([at(0), at(8), at(4)]);
}

function toHsl(colour) {
  const [red, green, blue] = channels(colour).map((value) => value / 255);
  const most = Math.max(red, green, blue);
  const range = most - Math.min(red, green, blue);
  const light = most - range / 2;
  const turn = !range ? 0 : most === red ? (green - blue) / range : most === green ? 2 + (blue - red) / range : 4 + (red - green) / range;
  return {
    h: Math.round(turn * 60 + 360) % 360,
    s: Math.round(range ? (100 * range) / (1 - Math.abs(2 * light - 1)) : 0),
    l: Math.round(light * 100),
  };
}

// Grey has no hue and black no saturation, so what a colour was made of is remembered.
const made = new Map();
const hslOf = (hex) => made.get(hex) ?? toHsl(toNumber(hex));
const hexOf = (hsl) => {
  const hex = toHex(fromHsl(hsl));
  if (made.size > 500) made.clear();
  made.set(hex, hsl);
  return hex;
};

const multiply = (first, second) => join(channels(first).map((value, at) => (value * channels(second)[at]) / 255));
const mix = (first, second, share) => join(channels(first).map((value, at) => value + (channels(second)[at] - value) * share));
// The colour a rainbow has at a moment. Speed 1 goes round in 100 seconds, speed 10 in 10.
const rainbow = (hex, speed, now) => {
  const { h, s, l } = hslOf(hex);
  return fromHsl({ h: (h + (now * 0.0036 * speed)) % 360, s: Math.max(s, 40), l: between(l, 25, 80) });
};

ext.parts = { ...ext.parts, between, readHex, toNumber, toHex, hslOf, hexOf, multiply, mix, rainbow };
