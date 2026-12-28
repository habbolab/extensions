const ext = oc.extension();

// Seconds the camera takes to get somewhere, seconds it stays there, and zoom in percent.
const GLIDES = [0, 1, 2, 3, 5, 8];
const HOLDS = [1, 2, 3, 5, 8, 10, 15];
const ZOOMS = [50, 100, 150, 200, 300];

// A shot: `at` is the tile in the middle of the view, `follow` a name that goes before it,
// `light` null, { user } or { tile: [x, y, z] }, and `text` the subtitle.
const kept = ext.state({ drafts: {}, scenes: [] }, { persist: true });
const shotsOf = (room) => kept.drafts[room] ?? [];
const setShots = (room, shots) => (kept.drafts = { ...kept.drafts, [room]: shots });
const nearestZoom = (percent) => ZOOMS.reduce((best, zoom) => (Math.abs(zoom - percent) < Math.abs(best - percent) ? zoom : best));
const newShot = (at, percent) => ({ at, follow: "", zoom: nearestZoom(percent), glide: 2, hold: 3, light: null, text: "" });

const changeShot = (room, index, changes) => setShots(room, shotsOf(room).map((shot, at) => (at === index ? { ...shot, ...changes } : shot)));
const removeShot = (room, index) => setShots(room, shotsOf(room).filter((_, at) => at !== index));
// Swaps a shot with the one before it, and says where it is now.
function earlier(room, index) {
  if (index < 1) return index;
  const shots = [...shotsOf(room)];
  [shots[index - 1], shots[index]] = [shots[index], shots[index - 1]];
  setShots(room, shots);
  return index - 1;
}

const seconds = (shots) => shots.reduce((sum, shot) => sum + shot.glide + shot.hold, 0);
// Which shot runs this many ms in, or -1 once all are done.
function shotAt(shots, time) {
  let end = 0;
  return shots.findIndex((shot) => time < (end += (shot.glide + shot.hold) * 1000));
}

function saveScene(name, room) {
  const scene = { name: name.trim() || `Scene ${kept.scenes.length + 1}`, room, shots: structuredClone(shotsOf(room)) };
  kept.scenes = [...kept.scenes.filter((other) => other.name !== scene.name), scene];
  return scene;
}
const loadScene = (scene, room) => setShots(room, structuredClone(scene.shots));
const removeScene = (name) => (kept.scenes = kept.scenes.filter((scene) => scene.name !== name));

ext.parts = { ...ext.parts, GLIDES, HOLDS, ZOOMS, kept, shotsOf, setShots, newShot, nearestZoom, changeShot, removeShot, earlier, seconds, shotAt, saveScene, loadScene, removeScene };
