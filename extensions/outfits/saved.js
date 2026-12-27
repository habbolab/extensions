const ext = oc.extension();

const saved = ext.state({ outfits: [] }, { persist: "outfits", keys: ["outfits"] });
saved.outfits = (Array.isArray(saved.outfits) ? saved.outfits : []).filter((outfit) => typeof outfit?.figure == "string" && outfit.figure);

const LINE = /([^|\n]*)\|\s*([MF])\s*\|\s*([a-z]{2}-\d+(?:[-.][a-z\d]+)*)/gi;
const BARE = /^\s*([a-z]{2}-\d+(?:-\d+)*(?:\.[a-z]{2}-\d+(?:-\d+)*)*)\s*$/;

function addOutfit(name, figure, gender) {
  const outfit = { name: String(name).trim() || `Outfit ${saved.outfits.length + 1}`, figure, gender };
  saved.outfits = [...saved.outfits, outfit];
  return outfit;
}
const removeOutfit = (outfit) => (saved.outfits = saved.outfits.filter((each) => each !== outfit));
function renameOutfit(outfit, name) {
  const renamed = { ...outfit, name: name.trim() || outfit.name };
  saved.outfits = saved.outfits.map((each) => (each === outfit ? renamed : each));
  return renamed;
}
function moveOutfit(outfit, by) {
  const outfits = [...saved.outfits];
  const from = outfits.indexOf(outfit);
  const to = from + by;
  if (from < 0 || to < 0 || to >= outfits.length) return;
  outfits.splice(to, 0, ...outfits.splice(from, 1));
  saved.outfits = outfits;
}

// An outfit is a line: name | M | hd-180-1.ch-210-66
const writeOutfits = (outfits = saved.outfits) => outfits.map(({ name, figure, gender }) => `${String(name).replace(/[|\n]/g, " ")} | ${gender === "F" ? "F" : "M"} | ${figure}`).join("\n");
// Adds what is not there yet, and tells how many.
function readOutfits(text, gender = "M") {
  const [, bare] = BARE.exec(text) ?? [];
  const found = bare ? [{ name: "", gender, figure: bare }] : [...text.matchAll(LINE)].map(([, name, sex, figure]) => ({ name, gender: sex.toUpperCase(), figure }));
  const fresh = found.filter(({ name, figure }) => !saved.outfits.some((outfit) => outfit.figure === figure && (!name.trim() || outfit.name === name.trim())));
  for (const { name, figure, gender: sex } of fresh) addOutfit(name, figure, sex);
  return { found: found.length, added: fresh.length };
}

ext.parts = { ...ext.parts, saved, addOutfit, removeOutfit, renameOutfit, moveOutfit, writeOutfits, readOutfits };
