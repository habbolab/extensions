const ext = oc.extension();
const { xml, INK, kept, known, here, nameOf, lookOf, tidy, isReal, onlyHere, setOnlyHere, change, put, reset, removeLook, forgetRoom, PAPERS, papersOf, paperOfRoom, nameOfPaper, drawPaper, addPicture, removePicture, pictureOf, middleOfScreen } = ext.parts;
const { pictures, stepper, setUpStepper, drawStepper, picker, setUpPicker, showLook } = ext.parts;
const { about, card, field, action, menu, heading, table, checkbox, CARD } = xml;

const TOP = CARD + 8;
const CELL = 42;
const ref = (key, more) => ({ get: () => lookOf()[key], set: (value) => change({ [key]: value, ...more?.(value) }) });
const state = ext.state({ kind: "wallpaper", sheet: 0, shelf: "looks", look: null, room: 0, name: "" });

const BACKS = { room: "As the room", colour: "Colour", rainbow: "Rainbow" };
const TINTED = { room: "As the room", night: "Night", warm: "Warm", colour: "Colour", rainbow: "Rainbow" };
const paperName = (kind, id) => (id ? `${PAPERS[kind].name.toLowerCase()} ${nameOfPaper(kind, id)}` : "");
const summaryOf = (changes) => {
  const look = { back: "room", tint: "room", ...changes };
  return {
    colours: [look.back !== "room" && `${BACKS[look.back]} behind`, look.tint !== "room" && `${TINTED[look.tint].toLowerCase()} over it`].filter(Boolean).join(", "),
    papers: [paperName("wallpaper", look.wallpaper), paperName("floor", look.floor), paperName("landscape", look.landscape), look.walls === "hidden" && "no walls"].filter(Boolean).join(", "),
  };
};
const upper = (text) => text && text[0].toUpperCase() + text.slice(1);

// The look that is on, the same on every page that changes it.
function drawTop(view, name, buttons) {
  const look = lookOf();
  const { colours, papers } = summaryOf(look);
  view.card(name, {
    title: here() ? nameOf(here()) : "All rooms",
    from: onlyHere() ? "Look of this room" : "Look of all rooms",
    status: isReal(look) ? "" : "Only on your screen",
    counts: upper(colours) || "Colours as the room",
    line: upper(papers) || "Papers as the room",
    buttons: buttons ?? [here() ? [onlyHere() ? "All rooms" : "Only here", () => setOnlyHere(!onlyHere())] : null, ["Save look", () => view.go("looks")], isReal(look) ? null : ["Reset", reset]],
  });
  showLook(view, `${name}_picture`, look);
}

const colours = {
  xml(w, h) {
    const half = Math.floor((w - 10) / 2);
    const tall = h - TOP;
    return about(0, 0, w, "colours") + ["back", "tint"].map((name, at) =>
      card(at * (half + 10), TOP, half, tall, `${name}_card`, heading(9, 6, at ? "Over the room" : "Behind the room") + picker(9, 26, half - 20, tall, name))).join("");
  },
  setUp(view) {
    const asColour = (mode, kind) => () => (["colour", "rainbow"].includes(lookOf()[mode]) ? null : { [mode]: kind });
    const back = setUpPicker(view, "back", Object.entries(BACKS), ref("back"), ref("backColour", asColour("back", "colour")), ["Speed", { step: 1, low: 1, high: 10 }, ref("speed")]);
    const tint = setUpPicker(view, "tint", Object.entries(TINTED), ref("tint"), ref("tintColour", asColour("tint", "colour")), ["Strength", { step: 5, low: 5, high: 100 }, ref("strength")]);
    this.fill = () => [back, tint].forEach((draw) => draw());
  },
  draw(view) {
    drawTop(view, "colours");
    this.fill();
    view.show("back_last_row", [lookOf().back, lookOf().tint].includes("rainbow"));
    view.show("tint_last_row", lookOf().tint !== "room");
  },
};

const paper = {
  xml(w, h) {
    const well = h - TOP - 32 - 50;
    Object.assign(this, { columns: Math.floor((w - 9) / (CELL + 3)), rows: Math.floor((well - 9) / (CELL + 3)) });
    const third = Math.floor((w - 16) / 3);
    const left = Math.floor((w - this.columns * (CELL + 3) + 3) / 2);
    return about(0, 0, w, "paper") + menu(0, TOP, 116, "kind") + action(124, TOP - 1, 104, "as_room", "As the room") +
      action(w - 128, TOP - 1, 28, "sheet_less", "<") + xml.label(w - 96, TOP + 4, 64, 17, "", "sheet_text", { tint: INK.text, align: "center" }) + action(w - 28, TOP - 1, 28, "sheet_more", ">") +
      xml.well(0, TOP + 32, w, well, "papers", pictures(left, Math.floor((well - this.rows * (CELL + 3) + 3) / 2), this.columns, this.rows, CELL, "paper")) +
      ["Walls", "Wall thickness", "Floor thickness"].map((caption, at) => heading(at * (third + 8) + 3, h - 43, caption) + menu(at * (third + 8), h - 24, third, ["walls", "wall_thick", "floor_thick"][at])).join("");
  },
  setUp(view) {
    const thick = [[0, "As the room"], [0.25, "Thinnest"], [0.5, "Thin"], [1, "Normal"], [2, "Thick"]];
    view.menu("kind", Object.entries(PAPERS).map(([kind, { name }]) => [kind, name]), { get: () => state.kind, set: (kind) => Object.assign(state, { kind, sheet: 0 }) });
    view.menu("walls", [["room", "As the room"], ["hidden", "Hidden"], ["shown", "Shown"]], ref("walls"));
    view.menu("wall_thick", thick, ref("wallThickness"));
    view.menu("floor_thick", thick, ref("floorThickness"));
    view.onClick("as_room", () => change({ [state.kind]: "" }));
    view.onClick("sheet_less", () => (state.sheet = Math.max(0, state.sheet - 1)));
    view.onClick("sheet_more", () => (state.sheet = Math.min(this.sheets() - 1, state.sheet + 1)));
    this.size = this.columns * this.rows;
    this.shown = [];
    for (let at = 0; at < this.size; at++) view.onClick(`paper_${at}`, () => this.shown[at] && change({ [state.kind]: this.shown[at] }));
  },
  sheets() {
    return Math.max(1, Math.ceil(papersOf(state.kind).length / this.size));
  },
  draw(view) {
    drawTop(view, "paper");
    const { kind, sheet } = state;
    const chosen = lookOf()[kind] || paperOfRoom(kind);
    this.shown = here() ? papersOf(kind).slice(sheet * this.size, (sheet + 1) * this.size) : [];
    view.write("sheet_text", here() ? `${sheet + 1} of ${this.sheets()}` : "No room");
    view.show("as_room", Boolean(lookOf()[kind]));
    for (let at = 0; at < this.size; at++) {
      const id = this.shown[at];
      view.show(`paper_${at}`, Boolean(id));
      view.show(`paper_${at}_on`, id === chosen);
      const bitmap = id ? drawPaper(kind, id) : null;
      const frame = view.find(`paper_${at}_picture`);
      if (frame.bitmap !== bitmap) Object.assign(frame, { disposesBitmap: false, bitmap });
    }
  },
};

const showPicture = ({ id, width }) => change({ picture: id, size: Math.max(5, Math.min(100, Math.round(60_000 / width))), ...middleOfScreen(lookOf()) });
const chooseFile = () => {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
  input.addEventListener("change", ext.guard(async () => {
    if (!input.files[0]) return;
    try {
      showPicture(await addPicture(input.files[0]));
    } catch (error) {
      ext.ui.toast(error.message);
    }
  }, "opening a picture"));
  input.click();
};
const PLACES = [["x", "Across", { step: 10, low: -9999, high: 9999 }], ["y", "Down", { step: 10, low: -9999, high: 9999 }], ["size", "Size %", { step: 5, low: 5, high: 800 }], ["see", "See through %", { step: 5, low: 0, high: 95 }]];
const PLACE = 74;
const picturePage = {
  xml(w, h) {
    const half = Math.floor((w - 40) / 2);
    const below = TOP + 32 + PLACE + 8;
    return about(0, 0, w, "own") + menu(0, TOP, Math.floor(w * 0.3), "layer") + menu(Math.floor(w * 0.3) + 8, TOP, Math.floor(w * 0.3), "fit") + checkbox(Math.floor(w * 0.6) + 24, TOP + 2, 130, "moves", "Moves along") +
      card(0, TOP + 32, w, PLACE, "places", PLACES.map(([key], at) => stepper(10 + (at % 2) * (half + 20), 11 + Math.floor(at / 2) * 28, half, `at_${key}`)).join("")) +
      table(0, below, w, h - below, "pictures");
  },
  setUp(view) {
    view.menu("layer", [["behind", "Behind the room"], ["over", "Over the room"]], ref("layer"));
    view.menu("fit", [["own", "Own size"], ["fill", "Fill the screen"]], ref("fit"));
    for (const [key, caption, limits] of PLACES) setUpStepper(view, `at_${key}`, caption, limits, ref(key));
    view.box("moves", { get: () => lookOf().moves, set: (moves) => change({ moves, ...middleOfScreen({ moves }) }) });
    view.table("pictures", [["Picture", ({ name }) => name, 0.7], ["Size", ({ width, height }) => `${width} by ${height}`, 0.3]], ({ id }) => id, showPicture);
  },
  draw(view) {
    const look = lookOf();
    const own = known.pictures.find(({ id }) => id === look.picture);
    const free = look.fit === "own";
    const remove = async () => (await ext.ui.confirm(`Remove ${own.name}?`, { yes: "Remove" })) && (change({ picture: "" }), removePicture(own.id));
    drawTop(view, "own", [["Add picture", chooseFile], own && ["Take away", () => change({ picture: "" })], own && ["Remove", remove]]);
    view.write("own_counts", own?.name ?? "No picture", view.w - 272);
    view.write("own_line", own ? `${own.width} by ${own.height}` : "");
    for (const [key] of PLACES) {
      drawStepper(view, `at_${key}`, look[key]);
      view.show(`at_${key}_row`, free || key === "see");
    }
    view.show("moves_row", free);
    view.tables.pictures.show(known.pictures, own);
  },
};

const looks = {
  xml: (w, h) =>
    about(0, 0, w, "saved") + menu(0, TOP, 130, "shelf") + field(138, TOP, w - 248, "look_name", "Name") + action(w - 102, TOP - 1, 102, "look_save", "Save look", "green", 26) +
    table(0, TOP + 34, w, h - TOP - 34, "looks") + table(0, TOP + 34, w, h - TOP - 34, "rooms"),
  setUp(view) {
    view.menu("shelf", [["looks", "Saved looks"], ["rooms", "Rooms"]], state.ref("shelf"));
    view.table("looks", [["Look", ({ name }) => name, 0.34], ["Colours", ({ look }) => upper(summaryOf(look).colours), 0.33], ["Papers", ({ look }) => upper(summaryOf(look).papers), 0.33]], ({ name }) => name, (look) => (state.look = look.name));
    view.table("rooms", [["Room", ({ name }) => name, 0.34], ["Colours", ({ look }) => upper(summaryOf(look).colours), 0.33], ["Papers", ({ look }) => upper(summaryOf(look).papers), 0.33]], ({ id }) => id, ({ id }) => (state.room = id));
    view.typed("look_name");
    view.onClick("look_save", () => {
      state.look = ext.parts.saveLook(view.valueOf("look_name")).name;
      state.shelf = "looks";
      view.fill("look_name", "");
    });
  },
  draw(view) {
    const saved = state.shelf === "looks";
    const rows = saved ? kept.looks : Object.entries(kept.rooms).map(([id, room]) => ({ id: Number(id), ...room }));
    const chosen = rows.find(({ id, name }) => (saved ? name === state.look : id === state.room)) ?? rows[0];
    view.show("looks_well", saved);
    view.show("rooms_well", !saved);
    view.tables[saved ? "looks" : "rooms"].show(rows, chosen);
    if (!chosen) {
      view.card("saved", { title: saved ? "No saved looks" : "No rooms", from: saved ? "" : "Every room has the same look" });
      return showLook(view, "saved_picture", lookOf());
    }
    const { colours: first, papers } = summaryOf(chosen.look);
    const remove = saved ? () => removeLook(chosen) : () => forgetRoom(chosen.id);
    view.card("saved", {
      title: chosen.name,
      status: JSON.stringify(tidy(lookOf())) === JSON.stringify(chosen.look) ? "On now" : "",
      counts: upper(first) || "Colours as the room",
      line: upper(papers) || "Papers as the room",
      buttons: [["Use", () => put(chosen.look)], ["Remove", remove]],
    });
    showLook(view, "saved_picture", chosen.look);
  },
};

ext.parts = { ...ext.parts, state, pages: { colours, paper, picture: picturePage, looks } };
