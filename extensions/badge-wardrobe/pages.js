const ext = oc.extension();
const { xml, INK, View, SLOTS, SETS, state, saved, read, wantRead, wear, sets, add, change, drop, same } = ext.parts;
const { about, field, table, CARD } = xml;
const { picture } = ext.ui.xml;
const SEARCH = CARD + 8;
const LIST = CARD + 40;
const NOW = 0;

const shown = ext.state({ set: NOW, badge: "", find: "", name: "" });
const texts = () => ext.ui.windowManager?.localization;
const nameOf = (code) => {
  const name = texts()?.getBadgeName?.(code);
  return name && !name.startsWith("badge_name_") ? name : code;
};
const count = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;

// Badge pictures are fetched when first asked for.
let waiting = null;
const paint = (view, name, code) => {
  const data = ext.game.engine?.sessionDataManager;
  const ready = Boolean(code && data?.getBadgeImageAssetName(code));
  view.find(name).visible = ready;
  if (code && !ready) {
    data?.getBadgeImage(code);
    waiting ??= ext.setTimeout(() => {
      waiting = null;
      view.render();
    }, 400);
  }
  if (!ready || view.pictures.get(name) === code) return;
  view.pictures.set(name, code);
  view.find(name).bitmap = data.getBadgeImage(code).clone();
};
// Five places in the picture of a card: three above two.
const PLACES = [[12, 20], [55, 20], [98, 20], [33, 66], [77, 66]];
const slots = (name) => PLACES.map(([x, y], at) => picture(x, y, 40, 40, `${name}_slot${at}`)).join("");

const unread = (view, name) => view.card(name, { title: state.busy ? "Reading your badges" : "Badges not read", status: state.failed ? "The hotel did not answer" : "", tone: INK.amber, buttons: state.busy ? [] : [["Read", read]] });

const emptyName = (view) => {
  view.fill("name", "");
  view.show("name_hint", true);
  shown.name = "";
};
const save = (view) => {
  const set = add(view.valueOf("name"), state.worn);
  if (!set) return ext.ui.toast(state.worn.length ? `${SETS} sets is the most` : "You wear no badges");
  emptyName(view);
  shown.set = set.id;
};
const remove = async (set) => (await ext.ui.confirm(`Delete the set ${set.name}?`)) && drop(set.id);
const rename = (view, set) => {
  change(set.id, { name: view.valueOf("name").trim().slice(0, 40) });
  emptyName(view);
};

const rows = () => [{ id: NOW, name: "Wearing now", codes: state.worn ?? [] }, ...sets()];
const still = (set) => set.codes.filter((code) => state.codes?.includes(code));
const wearing = (set) => Boolean(state.worn) && still(set).length > 0 && same(still(set), state.worn);

const pages = {};
pages.sets = {
  xml: (w, h) => about(0, 0, w, "set") + slots("set") + field(0, SEARCH, w, "name", "Name of a set") + table(0, LIST, w, h - LIST, "sets"),
  setUp(view) {
    view.table("sets", [
      ["Set", (set) => set.name, 0.3],
      ["Badges", (set) => set.codes.map(nameOf).join(", "), 0.56],
      ["Worn", (set) => (set.id !== NOW && wearing(set) ? "Yes" : ""), 0.14],
    ], (set) => set.id, (set) => (shown.set = set.id));
    view.typed("name", (words) => (shown.name = words));
  },
  draw(view) {
    const all = state.codes ? rows() : [];
    const set = all.find((each) => each.id === shown.set) ?? all[0];
    view.tables.sets.show(all, set);
    for (let at = 0; at < SLOTS; at++) paint(view, `set_slot${at}`, set?.codes[at]);
    if (!set) return unread(view, "set");
    const worn = wearing(set);
    const gone = set.codes.length - still(set).length;
    const typed = shown.name.trim();
    const buttons = set.id === NOW
      ? [set.codes.length && ["Save as set", () => save(view)], ["Read again", read]]
      : [
          !worn && ["Wear", () => wear(set.codes)],
          typed ? ["Rename", () => rename(view, set)] : !worn && state.worn.length && ["Save worn", () => change(set.id, { codes: [...state.worn] })],
          ["Delete", () => remove(set)],
        ];
    view.card("set", {
      title: set.name,
      from: count(set.codes.length, "badge"),
      status: state.busy ? "Changing" : set.id === NOW ? "" : gone ? `${count(gone, "badge")} you no longer have` : worn ? "You wear this set" : "Not worn",
      tone: worn && !state.busy ? INK.green : INK.amber,
      buttons: buttons.filter(Boolean),
    });
  },
};

const takeOff = (code) => wear(state.worn.filter((each) => each !== code));
const putOn = (code) => wear([...state.worn, code]);

pages.badges = {
  xml: (w, h) => about(0, 0, w, "badge") + field(0, SEARCH, w, "find", "Search") + table(0, LIST, w, h - LIST, "badges"),
  setUp(view) {
    view.table("badges", [
      ["Badge", (badge) => badge.name, 0.5],
      ["Code", (badge) => badge.code, 0.36],
      ["Worn", (badge) => (state.worn?.includes(badge.code) ? "Yes" : ""), 0.14],
    ], (badge) => badge.code, (badge) => (shown.badge = badge.code));
    view.typed("find", (words) => (shown.find = words));
  },
  draw(view) {
    const words = shown.find.trim().toLowerCase();
    const worn = state.worn ?? [];
    const rank = (badge) => (worn.includes(badge.code) ? worn.indexOf(badge.code) : SLOTS);
    const all = (state.codes ?? [])
      .map((code) => ({ code, name: nameOf(code) }))
      .filter((badge) => `${badge.name} ${badge.code}`.toLowerCase().includes(words))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const badge = all.find((each) => each.code === shown.badge) ?? all[0];
    view.tables.badges.show(all, badge);
    if (!state.codes) return unread(view, "badge");
    if (!badge) return view.card("badge", { title: state.codes.length ? "Nothing found" : "No badges" });
    const on = worn.includes(badge.code);
    const full = worn.length >= SLOTS;
    view.card("badge", {
      title: badge.name,
      from: badge.code,
      status: state.busy ? "Changing" : on ? "You wear it" : full ? `You already wear ${SLOTS}` : "Not worn",
      tone: on && !state.busy ? INK.green : INK.amber,
      line: texts()?.getBadgeDesc?.(badge.code)?.replace(/^badge_desc_.*/, "") ?? "",
      buttons: [on ? ["Take off", () => takeOff(badge.code)] : !full && ["Wear", () => putOn(badge.code)]].filter(Boolean),
    });
    // After the card, which hides a picture it was not given.
    paint(view, "badge_picture", badge.code);
  },
};

const view = new View({
  id: "badge-wardrobe",
  title: "Badge wardrobe",
  sections: [["sets", "Sets"], ["badges", "Badges"]],
  pages,
  head: (page) => (page === "sets" ? ["Sets", count(sets().length, "set")] : ["Badges", state.codes ? count(state.codes.length, "badge") : ""]),
  foot: () => ["Wearing", state.worn ? `${state.worn.length} of ${SLOTS}` : "Not read yet"],
  watch: [state, saved, shown, ext.game],
  command: ":badges",
  menu: "Badge wardrobe",
});
const draw = view.draw.bind(view);
view.draw = () => {
  wantRead();
  draw();
};
ext.parts = { ...ext.parts, view };
