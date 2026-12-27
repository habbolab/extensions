const ext = oc.extension();

const PARTS = [["hd", "Face"], ["hr", "Hair"], ["ha", "Hat"], ["he", "Hair extra"], ["ea", "Glasses"], ["fa", "Mask"], ["ch", "Shirt"], ["cc", "Jacket"], ["cp", "Print"], ["ca", "Jewelry"], ["lg", "Trousers"], ["sh", "Shoes"], ["wa", "Belt"], ["mc", "Extra"], ["pt", "Pet"]];
const NAMES = Object.fromEntries(PARTS);
// How often a random look has a part that can be left out.
const CHANCE = { hr: 0.97, sh: 0.95, ha: 0.3, he: 0.2, ea: 0.25, fa: 0.12, cc: 0.4, cp: 0.12, ca: 0.25, wa: 0.25, mc: 0.05, pt: 0.05 };

const clothes = () => ext.ui.windowManager?.avatarRenderer?.getFigureData() ?? null;
const session = () => ext.game.engine?.sessionDataManager ?? null;
const inventory = () => ext.game.engine?.catalog?.inventory ?? null;
const club = () => session()?.clubLevel ?? 0;

// "hd-180-1.ch-210-66-62" as { hd: [180, 1], ch: [210, 66, 62] }
const readFigure = (text) =>
  Object.fromEntries(String(text ?? "").split(".").map((part) => part.split("-")).filter(([type, id]) => type in NAMES && Number(id) > 0).map(([type, ...numbers]) => [type, numbers.map((number) => Number(number) || 0)]));
const writeFigure = (parts) => Object.entries(parts).map(([type, numbers]) => [type, ...numbers].join("-")).join(".");

// The hotel gives a look back in its own order, without the colours a part can not have.
const isSame = (one, other) => {
  const [a, b] = [readFigure(one), readFigure(other)];
  const types = Object.keys(a);
  return types.length > 0 && types.length === Object.keys(b).length && types.every((type) => b[type] && a[type].every((number, at) => b[type][at] === undefined || b[type][at] === number));
};

const setOf = (type, id) => clothes()?.getSetType(type)?.getPartSet(id) ?? null;
const coloursOf = (type) => {
  const kind = clothes()?.getSetType(type);
  return kind ? [...(clothes().getPalette(kind.paletteID)?.colors.values() ?? [])].filter(({ isSelectable }) => isSelectable) : [];
};
const layersOf = (set) => Math.max(1, ...(set?.parts ?? []).map(({ colorLayerIndex }) => colorLayerIndex));
const fits = (set, gender) => set.gender === "U" || set.gender === gender;
const setsOf = (type, gender) => (clothes()?.getSetType(type)?.partSets.getValues() ?? []).filter((set) => set.isSelectable && fits(set, gender)).sort((a, b) => a.clubLevel - b.clubLevel || Number(a.isSellable) - Number(b.isSellable) || a.id - b.id);

// The hotel tells once after the login which clothes are yours.
let told = false;
ext.packets.intercept("in", "FigureSetIds", () => (told = true));
const knowsMine = () => told || Boolean(inventory()?._figureSetIds?.length);
const mine = (set) => !set.isSellable || Boolean(inventory()?.hasFigureSetIdInInventory(set.id)) || readFigure(ext.game.me?.figure)[set.type]?.[0] === set.id;
const allowed = (set) => set.isSelectable && set.clubLevel <= club() && mine(set);
const freeColours = (type) => coloursOf(type).filter(({ clubLevel }) => clubLevel <= club());

// Why a part can not be worn: "club", "not yours", or "" when it can.
function problemOf(type, [id, ...colours], gender) {
  if (gender === ext.game.me?.gender && String(readFigure(ext.game.me.figure)[type]) === String([id, ...colours])) return "";
  const set = setOf(type, id);
  if (!set?.isSelectable || !fits(set, gender) || !mine(set)) return "not yours";
  const known = coloursOf(type);
  const level = Math.max(set.clubLevel, ...colours.map((colour) => known.find((each) => each.id === colour)?.clubLevel ?? 0));
  return level > club() ? "club" : "";
}
const missingFrom = (figure, gender, problem) => Object.entries(readFigure(figure)).filter(([type, part]) => (problem ? problemOf(type, part, gender) === problem : problemOf(type, part, gender))).map(([type]) => type);

// The look with only what you may wear. Your own part stays where the other one is not yours.
function wearable(figure, gender) {
  const parts = readFigure(figure);
  const own = readFigure(ext.game.me?.figure);
  for (const type of missingFrom(figure, gender)) {
    const [id, ...colours] = parts[type];
    const set = setOf(type, id);
    const free = freeColours(type);
    if (set && fits(set, gender) && allowed(set)) parts[type] = [id, ...colours.map((colour) => (free.some((each) => each.id === colour) ? colour : (free[0]?.id ?? 0)))];
    else if (own[type] && !problemOf(type, own[type], gender)) parts[type] = own[type];
    else delete parts[type];
  }
  for (const [type] of PARTS) {
    if (parts[type] || !clothes()?.getSetType(type)?.isMandatory(gender, club())) continue;
    const fallback = setsOf(type, gender).find(allowed);
    if (fallback) parts[type] = own[type] && !problemOf(type, own[type], gender) ? own[type] : [fallback.id, freeColours(type)[0]?.id ?? 0];
  }
  return writeFigure(parts);
}

const pick = (list, random) => list[Math.floor(random() * list.length)];
// A look out of what you may wear. `kept` are the parts that stay, `coloursOnly` keeps the clothes.
function randomLook(figure, gender, { kept = [], coloursOnly = false } = {}, random = Math.random) {
  const parts = readFigure(figure);
  const next = {};
  for (const [type] of PARTS) {
    const before = parts[type];
    if (kept.includes(type) || (coloursOnly && !before)) {
      if (before) next[type] = before;
      continue;
    }
    const needed = clothes()?.getSetType(type)?.isMandatory(gender, club());
    if (!coloursOnly && !needed && random() > CHANCE[type]) continue;
    const set = coloursOnly ? setOf(type, before[0]) : pick(setsOf(type, gender).filter(allowed), random);
    const colours = freeColours(type);
    if (!set || !colours.length) {
      if (before) next[type] = before;
      continue;
    }
    next[type] = [set.id, ...Array.from({ length: layersOf(set) }, () => pick(colours, random).id)];
  }
  return writeFigure(next);
}

ext.parts = { ...ext.parts, PARTS, NAMES, readFigure, writeFigure, isSame, setOf, setsOf, coloursOf, layersOf, club, mine, knowsMine, problemOf, missingFrom, wearable, randomLook };
