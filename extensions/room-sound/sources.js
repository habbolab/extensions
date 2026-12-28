const ext = oc.extension();

const FIRE = /fireplace|frplc|campfire|bonfire|brazier|firepit|floor_?fire|hween_c15_fire|arc_camp|(xmas11|xmas_c17|hygge_c18|vikings|vikings_outdoor|vikings_indoor)_?stove/;
// Water that is always there, and water that can be turned off.
const STILL = /bw_water|bw_pool_[ab]|stackable_water|bc_block_water|shallow|(^|_)pond|lotus_pool|summer_pool|aquarium|val13_water|yacht_mid_3/;
const RUNNING = /fountain|waterfall|shower|shwr|hottub|jacuzzi|bling_pool|jetset_tub/;

// The kind of sound a piece of furni makes, or nothing. One that can be turned on is quiet in its first state.
function soundOf({ className = "", state = "" }) {
  if (/^(clothing_|prizetrophy)/.test(className)) return "";
  const on = !["", "0"].includes(String(state));
  if (FIRE.test(className)) return on ? "fire" : "";
  if (STILL.test(className)) return "water";
  return RUNNING.test(className) && on ? "water" : "";
}

const within = (value, low, high) => Math.min(high, Math.max(low, value));
// Where something on the screen sounds from: left or right of the middle, and softer the further from it.
function place(x, y, width, height, zoom = 1) {
  const [right, down] = [(x - width / 2) / (width / 2), (y - height / 2) / (height / 2)];
  const near = within(1 - Math.hypot(right, down) * 0.55, 0.08, 1);
  return { gain: near * within(0.6 + zoom * 0.4, 0.6, 1.2), pan: within(right * 0.8, -1, 1) };
}

// Many of one kind are one sound: a bit louder for each, from where most of it is.
function blend(places) {
  const sum = places.reduce((total, { gain }) => total + gain, 0);
  if (!sum) return { gain: 0, pan: 0 };
  const loudest = Math.max(...places.map(({ gain }) => gain));
  return { gain: within(loudest + (sum - loudest) * 0.15, 0, 1.4), pan: places.reduce((total, { gain, pan }) => total + gain * pan, 0) / sum };
}

ext.parts = { ...ext.parts, soundOf, place, blend };
