const ext = oc.extension();
const { xml, INK, PARTS, NAMES, saved, addOutfit, removeOutfit, renameOutfit, moveOutfit, writeOutfits, readOutfits, club, knowsMine, missingFrom, isSame, wearable, randomLook, trying, isTrying, tryOn, stopTrying, effectsKnown, draft, clothesPage } = ext.parts;
const { about, action, field, heading, menu, table, checkbox, container, background, node, variable, CARD } = xml;

const TOP = CARD + 8;
const LOOKS = 12;
const ONLY_HERE = "Only on your screen";
const state = ext.state({ outfit: null, find: "", person: 0, look: null, looks: [], effect: 0, search: "", wanted: "" });
const locks = ext.state({ kept: [], coloursOnly: false }, { persist: "random" });
if (!Array.isArray(locks.kept)) locks.kept = [];

const has = (word, ...texts) => texts.some((text) => String(text ?? "").toLowerCase().includes(word.trim().toLowerCase()));
const me = () => ext.game.me;
const clubName = () => ["Without club clothes", "With HC clothes", "With VIP clothes"][Math.min(club(), 2)];

// The hotel ignores a look that comes too soon after the last one.
const AGAIN = 3000;
const TRIES = 3;
let wanted = null;
function wear(figure, gender) {
  if (!figure || !me()) return;
  stopTrying();
  const mark = (wanted = {});
  const ask = (left) => {
    if (wanted !== mark || !me() || (left < TRIES && isSame(figure, me().figure))) return;
    ext.packets.send("UpdateFigureData", figure, gender);
    if (left > 1) ext.setTimeout(() => ask(left - 1), AGAIN);
  };
  ask(TRIES);
}
const missingText = (figure, gender) =>
  [["Not yours", "not yours"], ["Club only", "club"]].map(([words, problem]) => [words, missingFrom(figure, gender, problem).map((type) => NAMES[type].toLowerCase())]).filter(([, parts]) => parts.length).map(([words, parts]) => `${words}: ${parts.join(", ")}`).join(". ");
// A state for a look that is not worn: what of it is not yours, or that it all is.
const ownership = (figure, gender) => {
  if (isSame(figure, me()?.figure)) return { status: "You wear this", tone: INK.green };
  const missing = missingText(figure, gender);
  return missing ? { status: missing, tone: INK.amber } : { status: "All yours", tone: INK.green };
};
const copyText = ext.guard(async (text, words = "Copied") => {
  await navigator.clipboard.writeText(text);
  ext.ui.toast(words);
}, "copying");
const keep = (name, figure, gender) => {
  addOutfit(name, figure, gender);
  ext.ui.toast("Saved");
};

const outfits = {
  xml: (w, h) =>
    about(0, 0, w, "outfit", "avatar") + field(0, TOP, w - 134, "find", "Search") + action(w - 126, TOP - 1, 60, "up", "Up") + action(w - 60, TOP - 1, 60, "down", "Down") +
    table(0, TOP + 32, w, h - TOP - 98, "outfits") +
    field(0, h - 56, w - 208, "name", "Name") + action(w - 200, h - 57, 122, "save", "Save what I wear", "green") + action(w - 72, h - 57, 72, "rename", "Rename") +
    field(0, h - 26, w - 208, "text", "Outfits as text") + action(w - 200, h - 27, 122, "add", "Add from text") + action(w - 72, h - 27, 72, "copy", "Copy all"),
  setUp(view) {
    view.table("outfits", [["Outfit", ({ name }) => name, 0.45], ["For", ({ gender }) => (gender === "F" ? "Girl" : "Boy"), 0.15], ["Clothes", ({ figure, gender }) => ownership(figure, gender).status, 0.4]], (outfit) => saved.outfits.indexOf(outfit), (outfit) => (state.outfit = outfit));
    view.typed("find", (find) => (state.find = find));
    view.typed("name");
    view.typed("text");
    view.onClick("up", () => state.outfit && moveOutfit(state.outfit, -1));
    view.onClick("down", () => state.outfit && moveOutfit(state.outfit, 1));
    view.onClick("save", () => {
      if (!me()) return;
      state.outfit = addOutfit(view.valueOf("name"), me().figure, me().gender);
      view.fill("name", "");
    });
    view.onClick("rename", () => {
      if (!state.outfit || !view.valueOf("name").trim()) return;
      state.outfit = renameOutfit(state.outfit, view.valueOf("name"));
      view.fill("name", "");
    });
    view.onClick("add", () => {
      const { found, added } = readOutfits(view.valueOf("text"), me()?.gender);
      ext.ui.toast(!found ? "No outfits in this text" : added ? `Added ${added} ${added === 1 ? "outfit" : "outfits"}` : "You have these already");
      if (found) view.fill("text", "");
    });
    view.onClick("copy", () => saved.outfits.length && copyText(writeOutfits(), `Copied ${saved.outfits.length} ${saved.outfits.length === 1 ? "outfit" : "outfits"}`));
  },
  draw(view) {
    if (state.outfit && !saved.outfits.includes(state.outfit)) state.outfit = null;
    const { outfit } = state;
    view.tables.outfits.show(saved.outfits.filter(({ name }) => has(state.find, name)), outfit);
    const shown = outfit ?? { name: "Your look now", figure: me()?.figure ?? "", gender: me()?.gender };
    // Until the hotel has told what is yours, a saved outfit is worn as it is.
    const put = () => wear(knowsMine() ? wearable(shown.figure, shown.gender) : shown.figure, shown.gender);
    view.card("outfit", {
      figure: shown.figure,
      title: shown.name,
      from: outfit ? (outfit.gender === "F" ? "Girl" : "Boy") : me()?.name,
      ...(outfit && ownership(outfit.figure, outfit.gender)),
      line: outfit?.figure,
      buttons: outfit ? [["Wear", put], ["Copy text", () => copyText(writeOutfits([outfit]))], ["Remove", () => removeOutfit(outfit)]] : [],
    });
  },
};

const others = () => (ext.game.room?.users ?? []).filter(({ kind, id, figure }) => kind !== "pet" && figure && id !== me()?.id);
const sexOf = ({ gender }) => (String(gender).toUpperCase() === "F" ? "F" : "M");
const people = {
  xml: (w, h) => about(0, 0, w, "person", "avatar") + field(0, TOP, w, "person_find", "Search") + table(0, TOP + 32, w, h - TOP - 32, "people"),
  setUp(view) {
    view.table("people", [["Habbo", ({ name }) => name, 0.3], ["Clothes", (user) => ownership(user.figure, sexOf(user)).status, 0.4], ["Motto", ({ motto }) => motto, 0.3]], ({ index }) => index, ({ index }) => (state.person = index));
    view.typed("person_find", (find) => (state.search = find));
  },
  draw(view) {
    const rows = others().filter(({ name, motto }) => has(state.search, name, motto));
    const chosen = rows.find(({ index }) => index === state.person) ?? rows[0];
    view.tables.people.show(rows, chosen);
    if (!chosen) return view.card("person", { title: ext.game.room ? "Nobody here" : "No room" });
    const { name, motto, figure } = chosen;
    const gender = sexOf(chosen);
    const part = missingFrom(figure, gender).length;
    view.card("person", {
      figure, title: name, from: motto, ...ownership(figure, gender), line: figure,
      buttons: [[part ? "Copy the rest" : "Copy", () => wear(wearable(figure, gender), gender)], ["Save it", () => keep(name, figure, gender)], ["Try on", () => (Object.assign(draft, { draft: figure, gender }), tryOn(figure, gender), view.go("try"))]],
    });
  },
};

const useMine = () => Object.assign(draft, { draft: me()?.figure ?? "", gender: me()?.gender === "F" ? "F" : "M" });
const fitting = {
  xml: (w, h) => clothesPage.xml(w, h, (width) => about(0, 0, width, "fitting", "avatar")),
  setUp: (view) => clothesPage.setUp(view),
  draw(view) {
    if (!draft.draft) useMine();
    clothesPage.draw(view);
    const { draft: figure, gender } = draft;
    const on = Boolean(trying.figure);
    view.card("fitting", {
      figure, title: "Try on", from: clothesPage.about(), status: on ? ONLY_HERE : "", tone: INK.amber, counts: missingText(figure, gender) || "All yours", line: figure,
      buttons: [on ? ["Stop", stopTrying] : ["Show on me", () => tryOn(figure, gender)], ["Save", () => keep("", figure, gender)], ["Copy text", () => copyText(figure)]],
    });
  },
};

const faceBox = (x, y, name) =>
  node("region", { x, y, width: 72, height: 106, params: 17, style: 0, name, treshold: 0 },
    background(0, 0, 72, 106, "ff222222", `${name}_on`, "", { visible: "false" }) + background(1, 1, 70, 104, "ffffffff", "", node("widget", { x: 0, y: 0, width: 90, height: 130, params: 16, style: 0, name: `${name}_face` }, "", variable("widget_type", "avatar_image", "String"))));
const roll = () => {
  const from = state.look ?? me()?.figure ?? "";
  if (!me()) return;
  state.look = randomLook(from, me().gender === "F" ? "F" : "M", locks);
  state.looks = [state.look, ...state.looks.filter((look) => look !== state.look)].slice(0, LOOKS);
};
const random = {
  xml(w, h) {
    const third = Math.floor((w - 16) / 3);
    this.faces = h - TOP > 290 ? Math.floor((w + 6) / 78) : 0;
    return about(0, 0, w, "random", "avatar") + heading(3, TOP, "Keep") + PARTS.map(([type, name], at) => checkbox(3 + (at % 3) * third, TOP + 20 + Math.floor(at / 3) * 24, third, `keep_${type}`, name)).join("") +
      background(0, TOP + 143, w, 1, "ffb4b4ae") + checkbox(3, TOP + 150, 140, "colours_only", "Colours only") +
      (this.faces ? heading(3, TOP + 182, "Last looks", "last_looks") + Array.from({ length: this.faces }, (_, at) => faceBox(at * 78, TOP + 202, `last_${at}`)).join("") : "");
  },
  setUp(view) {
    for (const [type] of PARTS)
      view.box(`keep_${type}`, { get: () => locks.kept.includes(type), set: (on) => (locks.kept = on ? [...locks.kept, type] : locks.kept.filter((each) => each !== type)) });
    view.box("colours_only", locks.ref("coloursOnly"));
    for (let at = 0; at < this.faces; at++) view.onClick(`last_${at}`, () => state.looks[at] && (state.look = state.looks[at]));
  },
  draw(view) {
    const { look } = state;
    const gender = me()?.gender === "F" ? "F" : "M";
    view.card("random", {
      figure: look ?? me()?.figure, title: look ? "Random look" : "Your look now", from: clubName(), ...(look && ownership(look, gender)), line: look,
      buttons: [["Another look", roll], look && ["Wear", () => wear(look, gender)], look && ["Save", () => keep("Random look", look, gender)]],
    });
    view.show("last_looks", state.looks.length > 0);
    for (let at = 0; at < this.faces; at++) {
      view.show(`last_${at}`, Boolean(state.looks[at]));
      view.show(`last_${at}_on`, state.looks[at] === look);
      if (state.looks[at]) view.avatar(`last_${at}_face`, state.looks[at]);
    }
  },
};

const effects = {
  xml: (w, h) => about(0, 0, w, "effect", "avatar") + field(0, TOP, w, "effect_find", "Search") + table(0, TOP + 32, w, h - TOP - 32, "effects"),
  setUp(view) {
    view.table("effects", [["Number", ({ id }) => id, 0.2], ["Effect", ({ name }) => name, 0.8]], ({ id }) => id, ({ id }) => {
      state.effect = id;
      if (trying.effect >= 0) trying.effect = id;
    });
    view.typed("effect_find", (find) => (state.wanted = find));
  },
  draw(view) {
    const rows = effectsKnown().filter(({ id, name }) => has(state.wanted, id, name));
    const chosen = effectsKnown().find(({ id }) => id === state.effect) ?? rows[0];
    view.tables.effects.show(rows, chosen);
    const on = trying.effect >= 0;
    view.card("effect", {
      figure: trying.figure || me()?.figure, title: chosen?.name ?? "No effects", from: chosen && `Effect ${chosen.id}`, status: on ? ONLY_HERE : "", tone: INK.amber,
      buttons: [on ? ["Stop", () => (trying.effect = -1)] : chosen && ["Try", () => (Object.assign(state, { effect: chosen.id }), (trying.effect = chosen.id))]],
    });
  },
};

ext.parts = { ...ext.parts, state, useMine, locks, wear, others, roll, pages: { outfits, people, try: fitting, random, effects } };
