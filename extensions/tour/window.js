const ext = oc.extension();
const { node, variable, background, container, label, picture, action, field, card, well, banner, sidebar } = ext.ui.xml;

const INK = { dark: "222222", text: "333333", small: "666666", grey: "777777", soft: "999999", green: "3f9b4c", amber: "c27c0e", red: "c0392b" };
const FRAME = 1073774593;
const TOP = 98;
const SIDE = 166;
const EDGE = 13;
const CARD = 128;
const PICTURE = [130, 106];
const FACE = [72, 106];
const BUTTONS = [["first", 10, 30, "green"], ["second", 44, 28, ""], ["third", 76, 28, ""]];

const pen = document.createElement("canvas").getContext("2d");
const cut = (words, width, font = "12px") => {
  pen.font = `${font} Ubuntu, sans-serif`;
  const plain = String(words ?? "").replace(/\s+/g, " ").slice(0, 200);
  if (pen.measureText(plain).width * 1.05 <= width) return plain;
  let end = plain.length;
  while (end && pen.measureText(`${plain.slice(0, end)}...`).width * 1.05 > width) end--;
  return `${plain.slice(0, end).trimEnd()}...`;
};

// The parts a page is made of. Sizes are in pixels, names are what `view` finds them by.
const line = (x, y, w, name, { ink = INK.grey, bold = false, size = 0 } = {}) => label(x, y, w, size ? 22 : 17, "", name, { tint: ink, style: bold ? "u_bold" : "", size });
const heading = (x, y, caption, name = "") => label(x, y, 240, 17, caption, name, { tint: INK.small, style: "u_bold" });
const menu = (x, y, w, name) => node("dropmenu", { x, y, width: w, height: 24, params: 177, style: 3, name });
const checkbox = (x, y, w, name, caption) =>
  container(x, y, w, 22, `${name}_row`,
    node("checkbox", { x: 0, y: 1, width: 20, height: 20, params: 17, style: 3, name }) +
    node("region", { x: 22, y: 0, width: w - 22, height: 22, params: 17, style: 0, name: `${name}_label`, treshold: 0 }, label(0, 1, w - 22, 17, caption, `${name}_text`, { tint: INK.text })));
const table = (x, y, w, h, name) => well(x, y, w, h, `${name}_well`, container(4, 4, w - 8, h - 8, name));
// How wide the text of a card is. Texts take the width of what is in them, so it can not be read from the window.
const cards = new Map();
const textX = { picture: PICTURE[0] + 22, avatar: FACE[0] + 22, none: 12 };
// The white card on top of a page: a picture or an avatar, a name with four lines, and up to three buttons.
const about = (x, y, w, name, kind = "picture") => {
  const left = textX[kind];
  const wide = w - left - 120;
  cards.set(name, wide);
  const shown = {
    picture: background(10, 10, ...PICTURE, "ffe9e9e1", "", picture(0, 0, ...PICTURE, `${name}_picture`)),
    avatar: background(10, 10, ...FACE, "ffe9e9e1", "", node("widget", { x: 0, y: 0, width: 90, height: 130, params: 16, style: 0, name: `${name}_face` }, "", variable("widget_type", "avatar_image", "String"))),
    none: "",
  }[kind];
  return card(x, y, w, CARD, `${name}_card`,
    shown + line(left, 9, wide, `${name}_title`, { ink: INK.dark, bold: true, size: 16 }) + line(left, 34, wide, `${name}_from`) + line(left, 54, wide, `${name}_status`, { ink: INK.green, bold: true }) +
    line(left, 75, wide, `${name}_counts`, { ink: INK.text }) + line(left, 95, wide, `${name}_line`) +
    BUTTONS.map(([at, top, h, kind]) => action(w - 112, top, 100, `${name}_${at}`, "", kind, h)).join(""));
};
const xml = { ...ext.ui.xml, line, heading, menu, checkbox, table, about, INK, CARD };

// The client's own table, drawn again only when what it shows is something else.
// What a window has from elsewhere is kept when it is thrown away: pictures are used again, and so is a drawing.
const letGo = (element) => {
  if (element.disposesBitmap) element.disposesBitmap = false;
  const drawing = element.setDisplayObject && element.getDisplayObject();
  drawing?.parent?.removeChild(drawing);
  for (const child of element.children ?? []) letGo(child);
};

class Table {
  constructor(view, name, columns, keyOf, pick) {
    Object.assign(this, { columns, keyOf });
    this.view = ext.ui.tableView(view.find(name), columns.map(([caption, , width], at) => [String(at), caption, width]), Boolean(pick));
    this.view.onRowSelectedCallback = ext.guard((row) => row && !this.busy && pick?.(row.data.item), `a row of ${name}`);
  }
  get scroll() {
    return this.view.tableItems?.scrollV ?? 0;
  }
  show(items, chosen = null) {
    this.busy = true;
    const rows = items.map((item) => {
      const cells = this.columns.map(([, read]) => String(read(item) ?? ""));
      return new ext.ui.Row({ key: this.keyOf(item), item }, (at) => cells[at], cells.join("\u0001"));
    });
    const drawn = rows.map((row) => `${row.identifier} ${row._shown}`).join("\n");
    const order = rows.map((row) => row.identifier).join("\n");
    // The client's table leaves rows that only change places where they are.
    if (order !== this.order) this.view._forceUpdate = true;
    this.order = order;
    if (drawn !== this.drawn) this.view.setObjects(rows);
    this.drawn = drawn;
    const key = chosen ? String(this.keyOf(chosen)) : null;
    if ((this.view.selected?.identifier ?? null) !== key) this.view.trySelect(rows.find((row) => row.identifier === key) ?? null);
    this.busy = false;
  }
}

class Menu {
  constructor(view, name, choices, ref) {
    Object.assign(this, { view, name, ref, choices: typeof choices == "function" ? choices : () => choices });
    view.find(name).addEventListener(oc.class("WindowEvent").WINDOW_EVENT_SELECTED, ext.guard(() => {
      // What was drawn is what was picked from: the list itself can have changed since.
      const picked = this.shown?.[view.find(name).selection]?.[0];
      if (!this.busy && picked !== undefined && picked !== ref.get()) ref.set(picked);
    }, `the ${name} menu`));
  }
  show() {
    const menu = this.view.find(this.name);
    const choices = this.choices();
    const captions = choices.map(([, caption]) => caption);
    this.busy = true;
    if (captions.join("\n") !== this.drawn) menu.populate(captions);
    this.drawn = captions.join("\n");
    this.shown = [...choices];
    const at = choices.findIndex(([value]) => value === this.ref.get());
    if (at >= 0 && menu.selection !== at) menu.selection = at;
    this.busy = false;
  }
}

// A window like the ones of openclient: a banner, sections on the left, and a page for each.
//   sections  [[id, caption]], each with nav/<id>.png; leave it out for a window with one page
//   pages     { id: { xml: (w, h) => layout, setUp(view), draw(view) } }
//   head      (id) => [title, text] for the banner, foot () => [name, text] below the sections
class View {
  constructor({ id, title, width = 760, height = 600, sections = [], pages, head, foot, watch = [], command, menu = title, onOpen }) {
    Object.assign(this, { id, title, sections, pages, head, foot, onOpen, presses: {}, pictures: new Map(), menus: {}, tables: {}, boxes: new Map() });
    this.wanted = [width, height];
    this.side = sections.length ? SIDE : EDGE - 5;
    this.fit();
    this.state = ext.state({ page: Object.keys(pages)[0], section: sections[0]?.[0] ?? "" });
    Object.assign(this, ext.ui.controls(() => this.win?.element));
    this.state.watch(() => this.render());
    for (const each of [watch].flat()) each.watch(() => this.render());
    if (command) ext.ui.command(command, () => this.toggle());
    if (menu) ext.ui.menu(menu, () => this.open());
    ext.setInterval(() => this.remember(), 1000);
    ext.listen(window, "resize", () => {
      this.resized?.();
      this.resized = ext.setTimeout(() => this.isOpen && this.outgrown() && this.open(), 300);
    });
  }
  // The size asked for, or what there is room for in the browser.
  room() {
    const [width, height] = this.wanted;
    return [Math.max(Math.min(560, width), Math.min(width, innerWidth - 10)), Math.max(Math.min(480, height), Math.min(height, innerHeight - 90))];
  }
  fit() {
    [this.width, this.height] = this.room();
    this.w = this.width - this.side - EDGE;
    this.h = this.height - TOP - 46;
  }
  outgrown() {
    const [width, height] = this.room();
    return width !== this.width || height !== this.height;
  }
  // A window keeps the size it was built with, so it is built again. Gives what was typed in it.
  rebuild() {
    if (!this.win?.element || !this.outgrown()) return [];
    this.remember();
    const typed = [...this.layout().matchAll(/name="([^"]+)_hint"/g)].filter(([, name]) => this.find(name)).map(([, name]) => [name, this.valueOf(name)]);
    letGo(this.win.element);
    this.win.dispose();
    this.win = null;
    this.presses = {};
    this.fit();
    return typed;
  }
  get isOpen() {
    return Boolean(this.win?.isOpen);
  }
  layout() {
    const { id, width, height, side, w, h } = this;
    const foot = this.foot ? background(8, h - 56, 134, 1, "ffb4b4ae") + label(10, h - 46, 130, 17, "", "foot_name", { tint: INK.small, style: "u_bold" }) + label(10, h - 28, 130, 17, "", "foot_text", { tint: "888888" }) : "";
    const pages = Object.entries(this.pages).map(([name, page]) => container(0, 0, w, h, `page_${name}`, page.xml(w, h), { visible: "false" })).join("");
    return `<layout name="${id}" width="${width}" height="${height}"><window>${node(
      "frame", { x: 90, y: 30, width, height, params: FRAME, style: 3, name: id, caption: this.title, color: "0xff418db0" },
      banner(width) + (this.sections.length ? sidebar(8, TOP, 150, h, this.sections, foot) : "") + container(side, TOP, w, h, "pages", pages))}</window></layout>`;
  }
  open() {
    const typed = this.rebuild();
    this.win ??= ext.ui.layout(this.layout());
    const fresh = !this.win.element;
    this.win.open();
    if (!this.win.element) return;
    if (fresh) this.setUp();
    for (const [name, value] of typed) this.fill(name, value);
    this.onOpen?.();
    this.render();
  }
  close() {
    this.win?.close();
  }
  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }
  // Shows a page. A page without a section of its own keeps the one it was opened from.
  go(page) {
    Object.assign(this.state, { page, ...(this.sections.some(([id]) => id === page) && { section: page }) });
  }
  setUp() {
    const [x, y] = ext.storage.get("place", [90, 30]);
    Object.assign(this.win.element, { x: Math.max(0, Math.min(x, innerWidth - this.width)), y: Math.max(0, Math.min(y, innerHeight - this.height)) });
    this.pictures.clear();
    this.boxes.clear();
    this.image("head_icon", ext.images["icon.png"]);
    for (const [id] of this.sections) {
      this.image(`nav_${id}_icon`, ext.images[`nav/${id}.png`]);
      this.onClick(`nav_${id}`, () => this.go(id));
    }
    for (const page of Object.values(this.pages)) page.setUp?.(this);
  }
  remember() {
    if (!this.isOpen) return;
    const place = [this.win.element.x, this.win.element.y];
    if (String(ext.storage.get("place", "")) !== String(place)) ext.storage.set("place", place);
  }
  render() {
    if (!this.isOpen) return;
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      if (this.isOpen) ext.guard(() => this.draw(), `drawing ${this.title}`)();
    });
  }
  draw() {
    const { page, section } = this.state;
    for (const name of Object.keys(this.pages)) this.show(`page_${name}`, name === page);
    for (const [id] of this.sections) {
      this.show(`nav_${id}_on`, id === section);
      this.tint(`nav_${id}_title`, id === section ? "ffffff" : INK.small);
    }
    const [title, words] = this.head?.(page) ?? [this.title, ""];
    this.write("head_title", title);
    this.write("head_text", words);
    if (this.foot) {
      const [name, note] = this.foot();
      this.write("foot_name", cut(name, 126, "bold 12px"));
      this.write("foot_text", cut(note, 126));
    }
    for (const [name, ref] of this.boxes) this.check(name, Boolean(ref.get()));
    for (const menu of Object.values(this.menus)) menu.show();
    this.pages[page].draw?.(this);
  }
  write(name, words, width = 0) {
    const caption = width ? cut(words, width) : String(words ?? "");
    if (this.find(name) && this.find(name).caption !== caption) this.setText(name, caption);
  }
  image(name, source) {
    const frame = this.find(name);
    if (!frame) return;
    frame.visible = Boolean(source);
    if (!source || this.pictures.get(name) === source) return;
    this.pictures.set(name, source);
    // The client throws a picture away with its window, or when another takes its place, and this one is kept for later.
    ext.ui.bitmap(source).then((bitmap) => this.pictures.get(name) === source && this.find(name) && (this.find(name).bitmap = bitmap.clone())).catch(() => {});
  }
  // The client draws an avatar somewhere in a bigger picture, so it is centred by what is drawn.
  avatar(name, figure) {
    const face = this.find(name);
    face.visible = Boolean(figure);
    if (figure && face.widget && face.widget.figure !== figure) {
      face.widget.figure = figure;
      ext.setTimeout(() => this.render(), 250);
    }
    const bitmap = face.findChildByName("bitmap")?.bitmap;
    if (!bitmap || bitmap === this.pictures.get(name)) return;
    this.pictures.set(name, bitmap);
    const { x, y, width, height } = bitmap.getColorBoundsRect(0xff000000, 0, false);
    if (width) Object.assign(face, { x: Math.round((FACE[0] - width) / 2) - x, y: Math.round((FACE[1] - height) / 2) - y });
  }
  // Fills a card made with xml.about. A button is [caption, run]; one that is left out is hidden.
  card(name, { picture = "", figure, title, from, status, tone = INK.green, counts, line, buttons = [] } = {}) {
    if (this.find(`${name}_face`)) this.avatar(`${name}_face`, figure);
    else this.image(`${name}_picture`, picture);
    const wide = cards.get(name);
    this.write(`${name}_title`, cut(title, wide, "bold 16px"));
    this.write(`${name}_status`, cut(status, wide, "bold 12px"));
    this.tint(`${name}_status`, tone);
    for (const [part, words] of Object.entries({ from, counts, line })) this.write(`${name}_${part}`, words, wide);
    BUTTONS.forEach(([at], index) => {
      const button = `${name}_${at}`;
      const pressed = buttons[index];
      this.show(button, Boolean(pressed));
      if (pressed) this.write(button, pressed[0]);
      if (!(button in this.presses)) this.onClick(button, () => this.presses[button]?.());
      this.presses[button] = pressed?.[1];
    });
  }
  // columns: [[caption, (item) => text, share of the width]]
  table(name, columns, keyOf, pick) {
    return (this.tables[name] = new Table(this, name, columns, keyOf, pick));
  }
  menu(name, choices, ref) {
    return (this.menus[name] = new Menu(this, name, choices, ref));
  }
  // Keeps a checkbox and a ref the same, both ways.
  box(name, ref) {
    const { WINDOW_EVENT_SELECTED: on, WINDOW_EVENT_UNSELECTED: off } = oc.class("WindowEvent");
    this.find(name).addEventListener(on, ext.guard(() => ref.get() || ref.set(true), name));
    this.find(name).addEventListener(off, ext.guard(() => ref.get() && ref.set(false), name));
    this.onClick(`${name}_label`, () => ref.set(!ref.get()));
    this.boxes.set(name, ref);
  }
  // A field with a hint that goes away while something is in it.
  typed(name, run) {
    this.onChange(name, () => {
      this.show(`${name}_hint`, !this.valueOf(name));
      run?.(this.valueOf(name));
    });
  }
}

ext.parts = { ...ext.parts, xml, INK, cut, View };
