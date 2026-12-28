const ext = oc.extension();
const { renderAvatar, enlarge, gifOf, newCanvas } = ext.parts;

const FRAME = 83;
const POSTURES = [["std", "Stand"], ["mv", "Walk"], ["sit", "Sit"], ["lay", "Lie"]];
const GESTURES = [["", "None"], ["sml", "Smile"], ["agr", "Angry"], ["srp", "Surprised"], ["sad", "Sad"]];
const DANCES = [[0, "None"], [1, "Dance"], [2, "Pogo mogo"], [3, "Duck funk"], [4, "The rollie"]];
const ACTIONS = [["", "None"], ["wave", "Wave"], ["blow", "Blow a kiss"], ["laugh", "Laugh"], ["cry", "Cry"], ["respect", "Respect"], ["idle", "Idle"], ["jump", "Jump"], ["67", "Six seven"], ["talk", "Talk"], ["Sleep", "Sleep"], ["drink", "Drink"]];
const DIRECTIONS = ["Back right", "Right", "Front right", "Front", "Front left", "Left", "Back left", "Back"].map((name, at) => [at, name]);
const HEADS = [[0, "Ahead"], [-1, "To the left"], [1, "To the right"]];
const SIGNS = [[-1, "None"], ...Array.from({ length: 11 }, (_, at) => [at, `${at}`]), [11, "Heart"], [12, "Skull"], [13, "Exclamation"], [14, "Football"], [15, "Smiley"], [16, "Red card"], [17, "Yellow card"]];
const SIZES = [[1, "1x pixels"], [2, "2x pixels"], [4, "4x pixels"]];
const SHEETS = [["directions", "Directions"], ["actions", "Actions"], ["dances", "Dances"], ["gestures", "Gestures"]];

const pose = ext.state({ posture: "std", direction: 2, head: 0, gesture: "", dance: 0, action: "", sign: -1, hand: 0, effect: 0, size: 2, sheet: "directions" }, { persist: true });
const chosen = ext.state({ who: 0 });

const people = () => (ext.game.room?.users ?? []).filter((user) => user.kind === "user" && user.id !== ext.game.me?.id);
const person = () => people().find((user) => user.id === chosen.who) ?? ext.game.me;
const whoChoices = () => [[0, "Me"], ...people().map((user) => [user.id, user.name])];

const look = () => ({ figure: person()?.figure ?? "", gender: person()?.gender ?? "M" });
const poseNow = () => {
  const { size, sheet, ...rest } = pose;
  return { ...rest, ...look() };
};

// What goes on a sheet, each a pose of its own.
function sheetPoses(kind, base) {
  const still = { ...base, posture: "std", gesture: "", dance: 0, action: "", sign: -1 };
  if (kind === "dances") return DANCES.slice(1).map(([dance]) => ({ ...still, dance }));
  if (kind === "gestures") return GESTURES.map(([gesture]) => ({ ...still, gesture }));
  if (kind === "actions") return [...POSTURES.map(([posture]) => ({ ...still, posture })), ...["wave", "blow", "laugh", "cry", "respect", "idle", "jump", "Sleep"].map((action) => ({ ...still, action }))];
  const ways = base.posture === "lay" ? [2, 4] : base.posture === "sit" ? [0, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
  return ways.map((direction) => ({ ...base, direction }));
}

// The first frame of each on one see through picture, standing on a common line.
function sheetOf(results) {
  const columns = results.length > 4 ? Math.min(results.length > 8 ? 6 : 4, results.length) : results.length;
  const width = Math.max(...results.map((each) => each.width)) + 8;
  const height = Math.max(...results.map((each) => each.height)) + 8;
  const canvas = newCanvas(columns * width, Math.ceil(results.length / columns) * height);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  results.forEach((each, at) => {
    const left = (at % columns) * width + Math.floor((width - each.width) / 2);
    const top = Math.floor(at / columns) * height + height - each.height - 4;
    pen.drawImage(each.frames[0], left, top);
  });
  return canvas;
}
async function renderSheet(kind, base) {
  const results = [];
  for (const each of sheetPoses(kind, base)) results.push(await renderAvatar(each));
  return sheetOf(results);
}

function gifBlob(frames, size) {
  const large = frames.map((frame) => enlarge(frame, size));
  const gif = gifOf(large[0].width, large[0].height, { clear: true });
  large.forEach((frame, at) => gif.add(frame.getContext("2d").getImageData(0, 0, frame.width, frame.height).data, at * FRAME));
  return new Blob(gif.end(large.length * FRAME), { type: "image/gif" });
}
const pngBlob = (canvas) => new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The picture could not be written")))));

let found = null;
function handItems() {
  const texts = ext.ui.windowManager?.localization;
  if (!texts) return [];
  if (found?.length) return found;
  found = [];
  for (let id = 1; id <= 2000; id++) {
    const name = texts.getLocalization(`handitem${id}`, "");
    if (name && name !== `handitem${id}`) found.push({ id, name });
  }
  return found;
}
let effects = null;
function effectList() {
  if (effects?.length) return effects;
  const texts = ext.ui.windowManager?.localization;
  effects = [...(ext.ui.windowManager?.avatarRenderer?.effectMap?.keys() ?? [])]
    .filter((id) => /^\d+$/.test(id))
    .map((id) => ({ id: Number(id), name: texts?.getLocalization(`fx_${id}`, "") || `Effect ${id}` }))
    .sort((a, b) => a.id - b.id);
  return effects;
}

ext.parts = { ...ext.parts, FRAME, POSTURES, GESTURES, DANCES, ACTIONS, DIRECTIONS, HEADS, SIGNS, SIZES, SHEETS, pose, chosen, person, whoChoices, poseNow, sheetPoses, sheetOf, renderSheet, gifBlob, pngBlob, handItems, effectList };
