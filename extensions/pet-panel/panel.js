const ext = oc.extension();
const { xml, INK, cut, View, state, commands, failed, pets, wantInfo, wantCommands, command, forget } = ext.parts;
const { about, table, CARD } = xml;
const { action, background } = ext.ui.xml;
const LIST = CARD + 8;
const TABLE = 272;
const COLUMNS = 3;
const ROWS = 12;
const ROW = 26;
const BAR = { x: 290, w: 170, y: { energy: 58, happiness: 79, experience: 99 } };

const shown = ext.state({ pet: 0, page: 0 });
const labelOf = (id) => ext.ui.windowManager?.localization?.getLocalization(`pet.command.${id}`, "") || `Command ${id}`;
const of = (value, most) => (value === undefined ? "" : `${value} of ${most}`);
const count = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;

const pictures = new Map();
const imageOf = (view, figure) => {
  if (!pictures.has(figure)) {
    pictures.set(figure, null);
    const { typeId, paletteId, color, customParts } = new (oc.class("PetFigureData"))(figure);
    const listener = { imageReady: (id, bitmap) => bitmap && (pictures.set(figure, bitmap), view.render()), imageFailed: () => {} };
    const image = ext.game.engine.getPetImage(typeId, paletteId, color, new (oc.class("Vector3d"))(90, 0, 0), 64, listener, true, 0, customParts, "std");
    if (image?.data && !pictures.get(figure)) pictures.set(figure, image.data);
  }
  return pictures.get(figure);
};
const paint = (view, bitmap) => {
  const frame = view.find("pet_picture");
  frame.visible = Boolean(bitmap);
  // The client throws a picture away when another takes its place, and this one is kept for later.
  if (bitmap && view.pictures.get("pet_picture") !== bitmap) frame.bitmap = bitmap.clone();
  if (bitmap) view.pictures.set("pet_picture", bitmap);
};
const bar = (view, name, value, most) => {
  const share = most > 0 ? Math.max(0, Math.min(1, value / most)) : 0;
  view.show(`${name}_track`, most > 0);
  view.show(`${name}_fill`, share > 0);
  if (share > 0) view.find(`${name}_fill`).width = Math.max(1, Math.round(BAR.w * share));
};

// The buttons on show, and for which pet and room.
let buttons = [];

const page = {
  xml: (w, h) => {
    const wide = Math.floor((w - TABLE - 8 - (COLUMNS - 1) * 4) / COLUMNS);
    const bars = Object.entries(BAR.y).map(([name, y]) => background(BAR.x, y, BAR.w, 8, "ffe0e0d8", `${name}_track`) + background(BAR.x, y, BAR.w, 8, { energy: "ffc27c0e", happiness: "ff3f9b4c", experience: "ff418db0" }[name], `${name}_fill`)).join("");
    const grid = Array.from({ length: COLUMNS * ROWS }, (_, at) => action(TABLE + 8 + (at % COLUMNS) * (wide + 4), LIST + Math.floor(at / COLUMNS) * ROW, wide, `command${at}`, "", "", 24)).join("");
    return about(0, 0, w, "pet") + bars + table(0, LIST, TABLE, h - LIST, "pets") + grid;
  },
  setUp(view) {
    view.table("pets", [
      ["Pet", (pet) => pet.name, 0.36],
      ["Level", (pet) => pet.level, 0.16],
      ["Energy", (pet) => pet.info?.energy ?? "", 0.22],
      ["Happy", (pet) => pet.info?.nutrition ?? "", 0.26],
    ], (pet) => pet.id, (pet) => Object.assign(shown, { pet: pet.id, page: 0 }));
    for (let at = 0; at < COLUMNS * ROWS; at++) view.onClick(`command${at}`, () => buttons[at]?.());
  },
  draw(view) {
    const all = pets();
    for (const pet of all) wantInfo(pet.id);
    const pet = all.find((each) => each.id === shown.pet) ?? all[0];
    view.tables.pets.show(all, pet);
    const { info } = pet ?? {};
    const room = ext.game.room?.id;
    const known = pet && commands.get(pet.id);
    if (pet) wantCommands(pet.id);
    const again = () => {
      forget();
      view.render();
    };
    if (!pet) {
      view.card("pet", { title: room ? "No pets of yours here" : "Not in a room" });
    } else {
      view.card("pet", {
        title: pet.name,
        from: `Level ${pet.level}${info ? ` of ${info.maxLevel}` : ""}`,
        status: info ? `Energy ${of(info.energy, info.maxEnergy)}` : failed.has(`PetInfo ${pet.id}`) ? "The hotel did not answer" : "Reading",
        tone: info ? INK.text : INK.amber,
        counts: info ? `Happiness ${of(info.nutrition, info.maxNutrition)}` : "",
        line: info ? `Experience ${of(info.experience, info.experienceRequiredToLevel)}` : "",
        buttons: [["Read again", again]],
      });
    }
    // After the card, which hides a picture it was not given.
    paint(view, pet && imageOf(view, pet.figure));
    bar(view, "energy", info?.energy, info?.maxEnergy);
    bar(view, "happiness", info?.nutrition, info?.maxNutrition);
    bar(view, "experience", info?.experience, info?.experienceRequiredToLevel);

    const ids = known?.enabledCommands ?? [];
    const rows = Math.min(ROWS, Math.floor((view.h - LIST + 2) / ROW));
    const places = rows * COLUMNS;
    const each = ids.length > places ? places - 1 : places;
    const pages = Math.max(1, Math.ceil(ids.length / each));
    const at = shown.page % pages;
    const here = ids.slice(at * each, (at + 1) * each).map((id) => [labelOf(id), () => command(room, pet.id, labelOf(id))]);
    if (pages > 1) here[places - 1] = ["More", () => shown.page++];
    buttons = here.map((button) => button?.[1]);
    const wide = view.find("command0").width - 12;
    for (let slot = 0; slot < COLUMNS * ROWS; slot++) {
      view.show(`command${slot}`, Boolean(here[slot]));
      if (here[slot]) view.write(`command${slot}`, cut(here[slot][0], wide));
    }
  },
};

const view = new View({
  id: "pet-panel",
  title: "Pet panel",
  pages: { pets: page },
  head: () => ["Pets", pets().length ? `${count(pets().length, "pet")} of yours here` : ""],
  watch: [state, shown, ext.game],
  command: ":pets",
  menu: "Pet panel",
});
ext.parts = { ...ext.parts, view };
