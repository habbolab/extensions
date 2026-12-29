const ext = oc.extension();
const { work, pause, stop, room, rights, whole, hotel, kindOf, titleOf, store, summaryOf, readFile, readOther, textsFor, writeFile, copyRoom, takeSection, asking, askItem, cancelTile, pasteSection, updateSection, moveSection, clearSection, putBack, goOn, buildRoom, availability, timeOf, readRoomWired, readBox, saveBox, SNAPSHOTS, linksBetween, buildProject, roomName, STEPS, Stopped } = ext.parts;
const { node, background, container, label, picture, action, field, card, well, banner, sidebar } = ext.ui.xml;

const W = Math.max(640, Math.min(760, innerWidth - 10));
const H = Math.max(520, Math.min(600, innerHeight - 90));
const PAGE_W = W - 179;
const PAGE_H = H - 144;
const CARD = 128;
const LIST = CARD + 40;
const DRAWING = [130, 106];
const TEXT_X = 152;
const TABS = [["rooms", "Rooms"], ["sections", "Sections"], ["build", "Build"], ["wired", "Wired"], ["projects", "Projects"], ["options", "Options"]];
const SAVES = !globalThis.openclientLaunch;
const DARK = "222222";
const GREY = "777777";
const GREEN = "3f9b4c";
const AMBER = "c27c0e";
const RED = "c0392b";

const state = ext.state({ tab: "rooms", more: false, picture: false, find: "", rooms: "", sections: "", build: "", project: "", box: 0, boxes: "problems", unfinished: "", reading: false });
const options = ext.state({ where: "new", from: "club", missing: "block", wired: true, walls: true, bots: true, translate: false, settings: true, backup: true }, { persist: true });
const CHOICES = {
  where: [["new", "A new room"], ["here", "This room"]],
  from: [["club", "Builders Club"], ["own", "My furni"]],
  missing: [["block", "Leave a glass block"], ["skip", "Leave it out"]],
  boxes: [["problems", "With a problem"], ["all", "All boxes"], ["trigger", "Triggers"], ["effect", "Effects"], ["condition", "Conditions"], ["selector", "Selectors"], ["addon", "Add-ons"], ["variable", "Variables"]],
};
const KINDS = { trigger: "Trigger", effect: "Effect", condition: "Condition", selector: "Selector", addon: "Add-on", variable: "Variable" };
let records = [];
let builds = [];
let projects = [];
let needs = { id: "", rows: [], busy: false };
let wired = { room: 0, boxes: [], problems: [] };
let started = null;
let win = null;

const count = (number) => (number ?? 0).toLocaleString("en");
const many = (number, word) => `${count(number)} ${word}${number === 1 ? "" : "s"}`;
const has = (word, ...texts) => texts.some((text) => String(text ?? "").toLowerCase().includes(word.trim().toLowerCase()));
const ago = (at) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 31 ? `${days} d ago` : days < 365 ? `${Math.floor(days / 30.4)} mo ago` : `${Math.floor(days / 365)} y ago`;
};
const lasts = (seconds) => (seconds < 90 ? "About a minute" : `About ${Math.round(seconds / 60)} minutes`);
const isRoom = ({ part }) => !part;
const summary = (id) => records.find((record) => record.id === id);
const chosenOf = (tab) => summary(state[tab]) ?? LISTS[tab]()[0];
const LISTS = {
  rooms: () => records.filter((record) => isRoom(record) && has(state.find, record.title, record.owner, record.hotel)),
  sections: () => records.filter((record) => record.part && has(state.find, record.title)),
};

async function look() {
  records = (await store.all("records")).map(summaryOf).sort((a, b) => b.at - a.at);
  builds = (await store.all("builds")).filter(({ done, ids, options: { where } }) => !done && (ids.length || where === "new")).map(({ ids, saved, carpet, ...build }) => ({ ...build, placed: ids.length })).sort((a, b) => b.at - a.at);
  projects = (await store.all("projects")).sort((a, b) => b.at - a.at);
  render();
}
// Every button that does something: errors are told, and what was made is shown.
const doing = (what, task) => async (...args) => {
  try {
    await task(...args);
  } catch (error) {
    if (!(error instanceof Stopped)) {
      ext.ui.toast(String(error?.message ?? error));
      if (!(error instanceof Error)) ext.fail(error, what);
    }
  }
  await look();
};
const go = (tab, changes) => Object.assign(state, { tab, more: false, picture: false, find: "", ...changes });
const optionsNow = async () => ({ ...options, ...(options.translate && { texts: await textsFor(hotel()) }) });

const copyThis = doing("copying the room", async (title) => {
  const record = await copyRoom(title || "");
  if (record) go("rooms", { rooms: record.id });
});
const copyPart = doing("copying a section", async (title) => {
  const record = await takeSection(title || `${roomName()} section`);
  if (record) go("sections", { sections: record.id });
});
const start = (id, task) => {
  const [before, since] = [started, work.since];
  started = { record: id };
  go("build", { build: id });
  return task().finally(() => {
    // Nothing was started after all, so what is shown is not the last thing that was.
    if (work.since === since) started = before;
    needs.at = 0;
  });
};
const withRecord = (what, task) => doing(what, async (id) => {
  const record = await store.get("records", id);
  if (record) await start(id, async () => task(record, await optionsNow()));
});
const build = withRecord("building", buildRoom);
const paste = withRecord("pasting", pasteSection);
const update = withRecord("updating", updateSection);
const restore = withRecord("putting back", putBack);
const resume = doing("building", async (id) => {
  const progress = await store.get("builds", id);
  if (progress) await start(progress.record, () => goOn(progress));
});
const move = doing("moving", () => start("", () => moveSection(null, null, options)));
const pickUp = doing("picking up", () => start("", () => clearSection(null, options)));
const drop = (table, id, text) => doing("deleting", async () => {
  if (await ext.ui.confirm(text, { yes: "Delete" })) await store.drop(table, id);
});
const buildAll = doing("building a project", async (project) => {
  const { where, ...rest } = await optionsNow();
  await start(project.rooms[0], () => buildProject(project, rest));
});

async function openFiles(files) {
  const done = [];
  for (const file of files) {
    const title = file.name.replace(/\.json$/i, "");
    const data = JSON.parse(await file.text());
    const other = await readOther(data, title);
    if (other) {
      done.push(other);
      continue;
    }
    for (const record of readFile(data, title)) {
      await store.put("records", { ...record, picture: ext.parts.drawing(record) });
      done.push(record.title);
    }
  }
  ext.ui.toast(done.length === 1 ? `Opened ${done[0]}` : `Opened ${done.length} files`);
}
const pickFiles = () => {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json", multiple: true });
  input.addEventListener("change", () => doing("opening files", openFiles)([...input.files].sort((a, b) => Number(/project|varmap|texts/.test(a.name)) - Number(/project|varmap|texts/.test(b.name)))));
  input.click();
};
const saveFile = doing("saving a copy", async (ids, name) => {
  const text = writeFile(await Promise.all(ids.map((id) => store.get("records", id))));
  if (!SAVES) {
    await navigator.clipboard.writeText(text);
    return ext.ui.toast("Copied");
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "room"}.json`;
  link.click();
  ext.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
});

async function need(id) {
  if (needs.id === id && Date.now() - (needs.at ?? 0) < 60_000) return;
  needs = { id, rows: [], busy: true, at: Date.now() };
  const record = await store.get("records", id);
  if (!record) return void (needs.id === id && (needs.busy = false));
  const time = timeOf(record, options);
  try {
    const rows = await availability(record, { walls: options.walls, fresh: !work.busy });
    if (needs.id === id) needs = { ...needs, rows, time, busy: false };
  } catch (error) {
    if (needs.id === id) needs = { ...needs, time, busy: false, failed: String(error?.message ?? error) };
  }
  render();
}
const readWired = doing("reading the wired", async () => {
  if (state.reading) return;
  await whole();
  state.reading = true;
  try {
    let read = 0;
    wired = await readRoomWired({
      seen() {
        wired.read = ++read;
        render();
      },
    });
  } finally {
    state.reading = false;
  }
});
const placeOf = ({ x, y }) => (x === undefined ? "" : `${x}, ${y}`);
const shortName = (name) => titleOf(name).replace(/^WIRED\s+/i, "");
const boxesShown = () => {
  const whys = new Map(wired.problems.map(({ id, why }) => [id, why]));
  const all = state.boxes === "problems" ? wired.problems : wired.boxes.filter(({ kind }) => state.boxes === "all" || kind === state.boxes).map((box) => ({ ...box, why: whys.get(box.id) ?? "" }));
  return all.filter(({ name, text, why }) => has(state.find, titleOf(name), text, why));
};
const variableOf = (id) => wired.variables?.get(id)?.name ?? "";
const aboutBox = ({ name, text, vars, delay }) => [SNAPSHOTS.has(name) ? "" : text, ...vars.map(variableOf), delay > 0 && `after ${delay / 2} s`].filter(Boolean).join(", ");
const show = (id) => {
  const engine = ext.game.engine?.roomEngine ?? ext.game.engine;
  if (room.floor.has(id)) engine?.selectRoomObject?.(room.id, id, 10);
};
const copyBox = doing("copying a wired box", async (box) => {
  const target = await askItem(`Click the ${shortName(box.name)} that gets the same settings`);
  if (target.name !== box.name) throw new Error("That is another kind of box");
  const still = () => room.id === wired.room && !room.leaving;
  if (!still()) throw new Error("You went to another room");
  const [from, to] = [await readBox(box.id), await readBox(target.id)];
  if (!from || !to) throw new Error("The box did not answer");
  if (!(await ext.ui.confirm(`Change the settings of this box in ${roomName()}?`, { yes: "Change" }))) return;
  if (!still()) throw new Error("You went to another room");
  const why = await saveBox({ ...from, id: target.id }, to);
  ext.ui.toast(why ? `Not saved: ${why.split(".").at(-1).replaceAll("_", " ")}` : "Saved");
});

const { find, setText, show: reveal, tint, onClick, onChange, valueOf, fill, check } = ext.ui.controls(() => win?.element);
const text = (x, y, w, name, tone = GREY, bold = false, size = 0) => label(x, y, w, size ? 22 : 17, "", name, { tint: tone, style: bold ? "u_bold" : "", size });
const small = (x, y, caption, name = "") => label(x, y, 200, 17, caption, name, { tint: "666666", style: "u_bold" });
const menu = (x, y, w, name) => node("dropmenu", { x, y, width: w, height: 24, params: 177, style: 3, name });
const checkbox = (x, y, name, caption, w) =>
  container(x, y, w, 22, `${name}_row`,
    node("checkbox", { x: 0, y: 1, width: 20, height: 20, params: 17, style: 3, name }) +
    node("region", { x: 22, y: 0, width: w - 22, height: 22, params: 17, style: 0, name: `${name}_label`, treshold: 0 }, label(0, 1, w - 22, 17, caption, `${name}_text`, { tint: "333333" })));
const listed = (x, y, w, h, name) => well(x, y, w, h, `${name}_well`, container(4, 4, w - 8, h - 8, name));
const page = (name, content) => container(0, 0, PAGE_W, PAGE_H, `page_${name}`, content, { visible: "false" });
const BAR = PAGE_W - TEXT_X - 126;
const BUTTONS = [["first", 10, 30, "green"], ["second", 44, 28, ""], ["third", 76, 28, ""]];
const about = (name) =>
  card(0, 0, PAGE_W, CARD, `${name}_card`,
    background(10, 10, ...DRAWING, "ffe9e9e1", `${name}_paper`, picture(0, 0, ...DRAWING, `${name}_picture`)) +
    text(TEXT_X, 9, PAGE_W - TEXT_X - 120, `${name}_title`, DARK, true, 16) +
    text(TEXT_X, 34, PAGE_W - TEXT_X - 120, `${name}_from`) +
    text(TEXT_X, 54, PAGE_W - TEXT_X - 120, `${name}_status`, GREEN, true) +
    text(TEXT_X, 75, PAGE_W - TEXT_X - 120, `${name}_counts`, "333333") +
    text(TEXT_X, 95, PAGE_W - TEXT_X - 120, `${name}_line`) +
    BUTTONS.map(([at, y, h, kind]) => action(PAGE_W - 112, y, 100, `${name}_${at}`, "", kind, h)).join(""));
const HALF = 226;

const layout = () =>
  `<layout name="room_tools" width="${W}" height="${H}"><window>${node(
    "frame", { x: 90, y: 30, width: W, height: H, params: 1073774593, style: 3, name: "room_tools", caption: "Super Room Tools", color: "0xff418db0" },
    banner(W) +
    sidebar(8, 98, 150, PAGE_H, TABS,
      background(8, PAGE_H - 56, 134, 1, "ffb4b4ae") +
      label(10, PAGE_H - 46, 130, 17, "", "me_name", { tint: "666666", style: "u_bold" }) +
      label(10, PAGE_H - 28, 130, 17, "", "me_text", { tint: "888888" })) +
    container(166, 98, PAGE_W, PAGE_H, "pages",
      page("rooms", about("rooms") + field(0, CARD + 8, PAGE_W - 158, "find_rooms", "Search") + action(PAGE_W - 150, CARD + 7, 150, "copy_room", "Copy this room", "green", 26) + listed(0, LIST, PAGE_W, PAGE_H - LIST, "rooms")) +
      page("sections", about("sections") + action(0, CARD + 7, 110, "copy_section", "Copy section", "green", 26) + action(116, CARD + 7, 112, "from_picture", "From a picture", "", 26) + action(234, CARD + 7, 64, "move", "Move", "", 26) + action(304, CARD + 7, 70, "pick_up", "Pick up", "", 26) + field(380, CARD + 8, PAGE_W - 380, "find_sections", "Search") + listed(0, LIST, PAGE_W, PAGE_H - LIST, "sections")) +
      page("more",
        action(0, 0, 90, "back", "Back") + label(100, 4, 300, 17, "", "more_where", { tint: "999999" }) +
        container(0, 32, PAGE_W, CARD, "", about("more")) +
        listed(0, CARD + 40, PAGE_W, PAGE_H - CARD - 74, "facts") +
        field(0, PAGE_H - 25, PAGE_W - 220, "title", "Name") + action(PAGE_W - 212, PAGE_H - 26, 110, "save_copy", SAVES ? "Save as file" : "Copy as text") + action(PAGE_W - 96, PAGE_H - 26, 96, "delete_copy", "Delete", "red")) +
      page("picture", drawing.layout) +
      page("build", about("build") +
        container(0, CARD + 8, PAGE_W, PAGE_H - CARD - 8, "build_none", small(2, 2, "Not finished") + listed(0, 22, PAGE_W, PAGE_H - CARD - 66, "unfinished") + action(PAGE_W - 110, PAGE_H - CARD - 36, 110, "go_on", "Go on", "green", 28) + action(PAGE_W - 228, PAGE_H - CARD - 36, 110, "forget", "Forget", "", 28)) +
        container(0, CARD + 8, PAGE_W, PAGE_H - CARD - 8, "build_check",
          small(2, 2, "Where") + menu(0, 20, 190, "where") + small(202, 2, "Use first") + menu(200, 20, 180, "from") + small(392, 2, "Missing furni") + menu(390, 20, PAGE_W - 390, "missing") +
          checkbox(0, 53, "wired_box", "Wired", 100) + checkbox(106, 53, "walls_box", "Wall items", 110) + checkbox(222, 53, "bots_box", "Bots", 86) + checkbox(312, 53, "translate_box", "Translate texts", 132) + checkbox(450, 53, "settings_box", "Room settings", 130) +
          listed(0, 84, PAGE_W, PAGE_H - CARD - 92, "needs")) +
        container(0, CARD + 8, PAGE_W, PAGE_H - CARD - 8, "build_busy",
          small(2, 2, "Steps") + listed(0, 22, HALF, PAGE_H - CARD - 30, "steps") + small(HALF + 10, 2, "", "problems_title") + listed(HALF + 8, 22, PAGE_W - HALF - 8, PAGE_H - CARD - 66, "problems") +
          action(PAGE_W - 228, PAGE_H - CARD - 36, 110, "build_other", "Close", "", 28) + action(PAGE_W - 110, PAGE_H - CARD - 36, 110, "again", "Try again", "green", 28)) +
        action(PAGE_W - 112, 10, 100, "pause_build", "Pause", "", 30) + action(PAGE_W - 112, 44, 100, "stop_build", "Stop", "red", 28) +
        background(TEXT_X, 60, BAR, 16, "ff0b0b0b", "bar", background(1, 1, BAR - 2, 14, "ffe9e9e1", "", background(1, 1, BAR - 4, 12, "ff3f9b4c", "bar_done", background(0, 0, BAR - 4, 5, "ff6cc07a", "bar_shine"))))) +
      page("wired", about("wired") + field(0, CARD + 8, PAGE_W - 304, "find_wired", "Search") + menu(PAGE_W - 296, CARD + 8, 150, "boxes") + action(PAGE_W - 138, CARD + 7, 138, "read_wired", "Read the wired", "green", 26) + listed(0, LIST, PAGE_W, PAGE_H - LIST, "wired")) +
      page("projects", about("projects") + field(0, CARD + 8, PAGE_W - 158, "project_name", "Name of a new project") + action(PAGE_W - 150, CARD + 7, 150, "new_project", "New project", "green", 26) +
        listed(0, LIST, HALF, PAGE_H - LIST, "projects") + listed(HALF + 8, LIST, PAGE_W - HALF - 8, PAGE_H - LIST, "members")) +
      page("options",
        small(2, 0, "Safety") + card(0, 20, PAGE_W, 40, "", checkbox(10, 9, "backup_box", "Copy the room before something in it is changed", 400)) +
        small(2, 72, "Files") + card(0, 92, PAGE_W, 48, "", action(10, 9, 120, "open_files", "Open files", "green", 28) + action(138, 9, 150, "save_all", SAVES ? "Save all copies" : "Copy all as text", "", 28) + label(300, 15, PAGE_W - 310, 17, "", "files_text", { tint: GREY })) +
        small(2, 152, "Commands") + listed(0, 172, PAGE_W, PAGE_H - 172, "commands"))))}</window></layout>`;

const pen = document.createElement("canvas").getContext("2d");
const cut = (words, width, font = "12px") => {
  pen.font = `${font} Ubuntu, sans-serif`;
  const plain = String(words ?? "").replace(/\s+/g, " ").slice(0, 200);
  if (pen.measureText(plain).width * 1.05 <= width) return plain;
  let end = plain.length;
  while (end && pen.measureText(`${plain.slice(0, end)}...`).width * 1.05 > width) end--;
  return `${plain.slice(0, end).trimEnd()}...`;
};
const write = (name, words) => {
  if (find(name) && find(name).caption !== String(words ?? "")) setText(name, words);
};

// The client's own table, drawn again only when what it shows is something else.
class Table {
  constructor(name, columns, keyOf, pick) {
    Object.assign(this, { columns, keyOf });
    this.view = ext.ui.tableView(find(name), columns.map(([caption, , width], at) => [String(at), caption, width]), Boolean(pick));
    this.view.onRowSelectedCallback = ext.guard((row) => row && !this.busy && pick?.(row.data.item), `a row of ${name}`);
  }
  show(items, chosen = null) {
    this.busy = true;
    const rows = items.map((item) => {
      const cells = this.columns.map(([, read]) => String(read(item) ?? ""));
      return new ext.ui.Row({ key: this.keyOf(item), item }, (at) => cells[at], cells.join("\u0001"));
    });
    const drawn = rows.map((row) => `${row.identifier} ${row._shown}`).join("\n");
    if (drawn !== this.drawn) this.view.setObjects(rows);
    this.drawn = drawn;
    const key = chosen && String(this.keyOf(chosen));
    if ((this.view.selected?.identifier ?? null) !== key) this.view.trySelect(rows.find((row) => row.identifier === key) ?? null);
    this.busy = false;
  }
}
class Menu {
  constructor(name, choices, target) {
    Object.assign(this, { name, choices, target });
    find(name).addEventListener(oc.class("WindowEvent").WINDOW_EVENT_SELECTED, ext.guard(() => {
      const picked = choices[find(name).selection]?.[0];
      if (!this.busy && picked !== undefined && picked !== target[name]) target[name] = picked;
    }, `the ${name} menu`));
  }
  show() {
    const menu = find(this.name);
    this.busy = true;
    if (!this.drawn) menu.populate(this.choices.map(([, words]) => words));
    this.drawn = true;
    const at = this.choices.findIndex(([value]) => value === this.target[this.name]);
    if (at >= 0 && menu.selection !== at) menu.selection = at;
    this.busy = false;
  }
}

const presses = {};
const pictures = new Map();
const pictured = (name, source) => {
  const frame = find(`${name}_picture`);
  frame.visible = Boolean(source);
  if (!source || pictures.get(name) === source) return;
  pictures.set(name, source);
  ext.ui.bitmap(source).then((bitmap) => pictures.get(name) === source && find(`${name}_picture`) && (find(`${name}_picture`).bitmap = bitmap.clone())).catch(() => {});
};
const CARD_TEXT = PAGE_W - TEXT_X - 120;
const drawCard = (at, { source = "", title = "", from, status, tone = GREEN, counts, line, buttons = [] }) => {
  pictured(at, source);
  write(`${at}_title`, cut(title, CARD_TEXT, "bold 16px"));
  write(`${at}_from`, cut(from, CARD_TEXT));
  write(`${at}_status`, cut(status, CARD_TEXT, "bold 12px"));
  tint(`${at}_status`, tone);
  write(`${at}_counts`, cut(counts, CARD_TEXT));
  write(`${at}_line`, cut(line, CARD_TEXT));
  BUTTONS.forEach(([button], index) => {
    const pressed = buttons[index];
    reveal(`${at}_${button}`, Boolean(pressed));
    if (pressed) write(`${at}_${button}`, pressed[0]);
    presses[`${at}_${button}`] = pressed?.[1];
  });
};

const statusOf = ({ missed, wired: read, boxes, backup, part, outside }) => {
  if (missed) return [`${count(missed)} not read`, AMBER];
  if (part && outside) return [`Uses ${count(outside)} furni outside the section`, AMBER];
  if (boxes && !read) return ["Without the settings of its wired", AMBER];
  return [backup ? "Backup" : boxes ? "Complete, with wired" : "Complete", GREEN];
};
const countsOf = (record) => [`${count(record.floor)} furni`, record.wall && `${count(record.wall)} on the wall`, record.boxes && `${count(record.boxes)} wired`, record.part && record.variables && many(record.variables, "variable")].filter(Boolean).join(", ");
const lineOf = (record) => [`Copied ${ago(record.at)}`, record.links && many(record.links, "link"), record.bots && many(record.bots, "bot")].filter(Boolean).join(", ");
const cardOf = (record, buttons) => {
  if (!record) return {};
  const [status, tone] = statusOf(record);
  const from = record.part ? `${record.size?.join(" x ") ?? ""} tiles${record.hotel ? `, from habbo.${record.hotel}` : ""}` : `habbo.${record.hotel || "?"}${record.owner ? `, by ${record.owner}` : ""}`;
  return { source: record.picture, title: record.title, from, status, tone, counts: countsOf(record), line: lineOf(record), buttons };
};
const isHere = (record) => !record.part && record.room === room.id && record.hotel === hotel();
const details = (id) => (state.more = id);

const facts = (record) => [
  ["Name", record.title], ["Hotel", record.hotel && `habbo.${record.hotel}`], ["Room", record.room], ["Copied", new Date(record.at).toLocaleString()], ["Size", record.size?.join(" x ")],
  ["Furni", count(record.floor)], ["On the wall", record.wall && count(record.wall)], ["Wired boxes", record.boxes && count(record.boxes)], ["Settings read", record.boxes && count(record.wired)], ["Variables", record.variables && count(record.variables)],
  ["Links", record.links && count(record.links)], ["Bots", record.bots && count(record.bots)], ["Outside the section", record.outside && `${count(record.outside)} furni`], ["Not read", record.missed && count(record.missed)],
].filter(([, value]) => value);

const COMMANDS = [
  [":roomtools", "Open this window"], [";copy name", "Copy this room"], [";section name", "Copy a section"], [";paste", "Paste the section you picked"], [";move", "Move a section"], [";pickup", "Pick up a section"], [";pause", "Pause, and go on"], [";stop", "Stop"],
];
const HEADS = {
  rooms: () => ["Rooms", many(records.filter(isRoom).length, "room")],
  sections: () => ["Sections", many(records.filter(({ part }) => part).length, "section")],
  build: () => ["Build", work.busy ? `${work.title}${left() ? `, ${left()}` : ""}` : (summary(state.build)?.title ?? "")],
  wired: () => ["Wired", state.reading ? `Reading, ${count(wired.read)} done` : wired.room === room.id && wired.boxes.length ? `${count(wired.boxes.length)} boxes in this room` : ""],
  projects: () => ["Projects", many(projects.length, "project")],
  options: () => ["Options", hotel() ? `habbo.${hotel()}` : ""],
};
const left = () => {
  if (!work.busy || !needs.time || needs.id !== started?.record) return "";
  const minutes = Math.ceil((needs.time - (Date.now() - work.since) / 1000) / 60);
  return minutes > 0 ? `${many(minutes, "minute")} left` : "";
};
const share = () => {
  const at = work.steps.findIndex(({ name }) => name === work.step);
  if (!work.busy) return work.failed ? 0 : 1;
  return work.total ? work.done / work.total : Math.max(0, at) / Math.max(1, work.steps.length);
};
const isShown = () => Boolean(started) && (work.busy || work.steps.length > 0) && state.build === started.record;

let tables = {};
let menus = {};
let named = null;
const byId = ({ id }) => id;
const pages = {
  rooms() {
    const chosen = chosenOf("rooms");
    tables.rooms.show(LISTS.rooms(), chosen);
    drawCard("rooms", chosen ? cardOf(chosen, [["Build", () => go("build", { build: chosen.id })], ["Details", () => details(chosen.id)], isHere(chosen) && ["Put back", () => restore(chosen.id)]].filter(Boolean)) : { title: "No rooms yet", from: "Copy the room you are in, or open a file" });
  },
  sections() {
    const chosen = chosenOf("sections");
    tables.sections.show(LISTS.sections(), chosen);
    drawCard("sections", chosen ? cardOf(chosen, [["Paste", () => paste(chosen.id)], ["Update", () => update(chosen.id)], ["Details", () => details(chosen.id)]]) : { title: "No sections yet" });
  },
  more() {
    const record = summary(state.more);
    if (!record) return void (state.more = false);
    write("more_where", record.part ? "Sections" : "Rooms");
    drawCard("more", cardOf(record, [record.part ? ["Paste", () => paste(record.id)] : ["Build", () => go("build", { build: record.id })], isHere(record) && ["Put back", () => restore(record.id)]].filter(Boolean)));
    tables.facts.show(facts(record));
    if (named !== record.id) fill("title", record.title);
    named = record.id;
  },
  build() {
    const record = summary(state.build);
    const shown = isShown();
    for (const [name, on] of [["build_busy", shown], ["build_check", !shown && Boolean(record)], ["build_none", !shown && !record], ["bar", shown], ["pause_build", shown], ["stop_build", shown]]) reveal(name, on);
    if (shown) return busyPage(record);
    if (!record) {
      const picked = builds.find(({ id }) => id === state.unfinished) ?? builds[0];
      tables.unfinished.show(builds, picked);
      for (const name of ["go_on", "forget"]) reveal(name, Boolean(picked));
      return drawCard("build", { title: "Nothing picked", from: "Pick a room or a section to build", buttons: [["Rooms", () => go("rooms")], ["Sections", () => go("sections")]] });
    }
    for (const name of ["where", "from", "missing"]) menus[name].show();
    find("where").visible = !record.part;
    for (const name of ["wired", "walls", "bots", "translate", "settings"]) check(`${name}_box`, options[name]);
    reveal("settings_box_row", !record.part && options.where === "new");
    if (needs.id !== record.id || (!needs.at && !needs.busy)) need(record.id);
    const missing = needs.rows.reduce((sum, row) => sum + row.missing, 0);
    const total = record.floor + (options.walls ? record.wall : 0);
    tables.needs.show(needs.rows);
    drawCard("build", {
      ...cardOf(record),
      from: `${countsOf(record)}`,
      status: needs.busy ? "Looking at your furni" : needs.failed ? needs.failed : missing ? `${count(total - missing)} of ${count(total)} can be placed` : "Everything can be placed",
      tone: needs.busy ? GREY : missing || needs.failed ? AMBER : GREEN,
      counts: needs.time ? lasts(needs.time) : "",
      line: record.part ? "" : options.where === "new" ? "The new room is hidden" : `In ${here() || "this room"}`,
      buttons: [["Start", () => (record.part ? paste : build)(record.id)], ["Pick another", () => go(record.part ? "sections" : "rooms", { build: "" })]],
    });
  },
  wired() {
    menus.boxes.show();
    const rows = wired.room === room.id ? boxesShown() : [];
    const box = rows.find(({ id }) => id === state.box) ?? rows[0];
    tables.wired.show(rows, box);
    write("read_wired", wired.room === room.id && wired.boxes.length ? "Read all again" : "Read the wired");
    if (!box) return drawCard("wired", { source: ext.images["nav/box.png"], title: wired.room !== room.id || !wired.boxes.length ? "Not read yet" : state.boxes === "problems" ? "No problems" : "Nothing found" });
    const stack = wired.boxes.filter(({ x, y }) => x === box.x && y === box.y).length;
    drawCard("wired", {
      source: ext.images["nav/box.png"], title: titleOf(box.name), from: `Tile ${placeOf(box)}, in a stack of ${stack}`, status: box.why, tone: RED, counts: aboutBox(box),
      line: box.items.length ? `${count(box.items.length + box.items2.length)} furni picked` : "",
      buttons: [["Open", () => oc.send("Open", box.id)], ["Show", () => show(box.id)], ["Copy to", () => copyBox(box)]],
    });
  },
  projects() {
    const project = projects.find(({ id }) => id === state.project) ?? projects[0];
    tables.projects.show(projects, project);
    const rooms = project?.rooms ?? [];
    tables.members.show(project ? records.filter((record) => isRoom(record) && !record.backup).map((record) => ({ ...record, on: rooms.includes(record.id), project })) : []);
    if (!project) return drawCard("projects", { title: "No projects yet" });
    const members = rooms.map(summary).filter(Boolean);
    drawCard("projects", {
      source: members[0]?.picture, title: project.title, from: many(members.length, "room"), status: project.linked === undefined ? "" : `${many(project.linked, "link")} between them`,
      counts: members.length ? `${count(members.reduce((sum, { floor }) => sum + floor, 0))} furni` : "", line: members.map(({ title }) => title).join(", "),
      buttons: [members.length > 0 && ["Build all", () => buildAll(project)], ["Delete", drop("projects", project.id, `Delete the project ${project.title}? Its rooms stay.`)]].filter(Boolean),
    });
  },
  options() {
    check("backup_box", options.backup);
    write("files_text", many(records.length, "copy").replace(/copys$/, "copies"));
    tables.commands.show(COMMANDS);
  },
};
const here = () => (room.id ? roomName() : "");
function busyPage(record) {
  const problems = work.problems;
  const ended = !work.busy;
  reveal("bar", true);
  const width = Math.max(1, Math.round((BAR - 4) * Math.min(1, share())));
  for (const name of ["bar_done", "bar_shine"]) if (find(name).width !== width) find(name).width = width;
  find("bar").visible = share() > 0;
  const now = work.steps.findIndex(({ name }) => name === work.step);
  tables.steps.show(work.steps.filter(({ state: done }, at) => done || at >= now), work.steps.find(({ name }) => name === work.step));
  tables.problems.show(problems);
  write("problems_title", problems.length ? `Not right (${count(problems.length)})` : "Nothing went wrong");
  reveal("again", ended && Boolean(builds.find((each) => each.record === record?.id)));
  reveal("build_other", ended);
  drawCard("build", {
    source: record?.picture,
    title: ended ? (work.failed ? work.note : work.title.replace(/^\w+/, (word) => ({ Building: "Built", Pasting: "Pasted", Updating: "Updated", Copying: "Copied", Putting: "Put", Moving: "Moved", Picking: "Picked" })[word] ?? word)) : work.paused ? "Paused" : work.step,
    from: work.total && !ended ? `${count(work.done)} of ${count(work.total)}` : work.title,
    counts: "",
    line: problems.length ? `${count(problems.length)} not right` : "",
  });
  for (const name of ["pause_build", "stop_build"]) reveal(name, !ended);
  write("pause_build", work.paused ? "Go on" : "Pause");
  tint("build_line", problems.length ? RED : GREY);
}

const drawing = ext.parts.picturePage({
  W: PAGE_W, H: PAGE_H, CARD, GREEN, AMBER, about, small, menu, Menu, find, fill, valueOf, onClick, onChange, reveal, drawCard, pictured, doing, count,
  render: () => render(),
  open: () => go("sections", { picture: true }),
  close: () => (state.picture = false),
  done: (id) => go("sections", { sections: id }),
});
pages.picture = drawing.draw;

let frame = 0;
const render = () => {
  if (!win?.isOpen) return;
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    if (win.isOpen) ext.guard(draw, "drawing the window")();
  });
};
function draw() {
  const shown = state.picture ? "picture" : state.more && state.tab in LISTS ? "more" : state.tab;
  for (const name of Object.keys(pages)) reveal(`page_${name}`, name === shown);
  for (const [id] of TABS) {
    reveal(`nav_${id}_on`, id === state.tab);
    tint(`nav_${id}_title`, id === state.tab ? "ffffff" : "666666");
  }
  const [title, words] = HEADS[state.tab]();
  write("head_title", title);
  write("head_text", asking.text || words);
  write("me_name", cut(here() || "No room", 126, "bold 12px"));
  write("me_text", !room.id ? "" : rights() ? "You can build here" : "You can only look");
  pages[shown]();
}

function setUp() {
  const icon = (name, file) => ext.ui.bitmap(ext.images[file]).then((bitmap) => (find(name).bitmap = bitmap.clone())).catch(() => {});
  icon("head_icon", "icon.png");
  for (const [id] of TABS) {
    icon(`nav_${id}_icon`, `nav/${id}.png`);
    onClick(`nav_${id}`, () => go(id));
  }
  pictures.clear();
  const numbers = (key) => (row) => count(row[key]);
  tables = {
    rooms: new Table("rooms", [["Room", ({ title, backup }) => (backup ? `${title} (backup)` : title), 0.4], ["Hotel", ({ hotel }) => hotel, 0.12], ["Furni", numbers("floor"), 0.14], ["Wired", numbers("boxes"), 0.14], ["Copied", ({ at }) => ago(at), 0.2]], byId, ({ id }) => (state.rooms = id)),
    sections: new Table("sections", [["Section", ({ title }) => title, 0.36], ["Size", ({ size }) => size?.join(" x "), 0.13], ["Furni", numbers("floor"), 0.12], ["Wired", numbers("boxes"), 0.12], ["Variables", numbers("variables"), 0.13], ["Copied", ({ at }) => ago(at), 0.14]], byId, ({ id }) => (state.sections = id)),
    facts: new Table("facts", [["About", ([name]) => name, 0.3], ["", ([, value]) => value, 0.7]], ([name]) => name),
    needs: new Table("needs", [["Furni", ({ title }) => title, 0.4], ["Needed", numbers("needed"), 0.14], ["Builders Club", ({ club }) => (club ? "yes" : "-"), 0.18], ["Inventory", numbers("own"), 0.14], ["Missing", ({ missing }) => missing || "", 0.14]], ({ key }) => key),
    unfinished: new Table("unfinished", [["Name", ({ title }) => title, 0.5], ["Placed", numbers("placed"), 0.2], ["Started", ({ at }) => ago(at), 0.3]], byId, ({ id }) => (state.unfinished = id)),
    steps: new Table("steps", [["Step", ({ name }) => name, 0.56], ["", ({ name, state: done }) => (name === work.step && work.busy ? (work.total ? `${count(work.done)} of ${count(work.total)}` : "busy") : done), 0.44]], ({ name }) => name, () => {}),
    problems: new Table("problems", [["Furni", ({ what }) => what, 0.42], ["Tile", ({ where }) => where, 0.17], ["Why", ({ why }) => why, 0.41]], ({ key }) => key),
    wired: new Table("wired", [["Box", ({ name, kind }) => shortName(name) || KINDS[kind], 0.46], ["Tile", placeOf, 0.12], ["Problem", ({ why, text: words }) => why || words, 0.42]], ({ id, why }) => `${id} ${why}`, ({ id }) => (state.box = id)),
    projects: new Table("projects", [["Project", ({ title }) => title, 0.7], ["Rooms", ({ rooms }) => rooms.length, 0.3]], byId, ({ id }) => (state.project = id)),
    members: new Table("members", [["Room", ({ title }) => title, 0.6], ["Furni", numbers("floor"), 0.2], ["In it", ({ on }) => (on ? "yes" : ""), 0.2]], byId, ({ id, on, project }) => member(project, id, !on)),
    commands: new Table("commands", [["Type", ([word]) => word, 0.35], ["", ([, words]) => words, 0.65]], ([word]) => word),
  };
  menus = Object.fromEntries(Object.entries(CHOICES).map(([name, choices]) => [name, new Menu(name, choices, name in options ? options : state)]));
  const typed = (name, run) => onChange(name, () => {
    reveal(`${name}_hint`, !valueOf(name));
    run?.(valueOf(name));
  });
  for (const name of ["rooms", "sections", "wired"]) typed(`find_${name}`, (words) => (state.find = words));
  typed("project_name");
  let writing = null;
  typed("title", (title) => {
    const id = state.more;
    if (named !== id || !title.trim() || title === summary(id)?.title) return;
    writing?.();
    writing = ext.setTimeout(doing("naming a copy", async () => store.put("records", { ...(await store.get("records", id)), title: title.trim() })), 400);
  });
  for (const at of ["rooms", "sections", "more", "picture", "build", "wired", "projects"]) for (const [button] of BUTTONS) onClick(`${at}_${button}`, () => presses[`${at}_${button}`]?.());
  const presser = {
    copy_room: () => copyThis(), copy_section: () => copyPart(), from_picture: drawing.pick, move, pick_up: pickUp, read_wired: readWired, open_files: pickFiles,
    back: () => (state.more = false),
    pause_build: () => pause(!work.paused),
    stop_build: stop,
    save_copy: () => saveFile([state.more], summary(state.more).title),
    save_all: () => saveFile(records.map(byId), "room-tools"),
    delete_copy: () => drop("records", state.more, `Delete the copy of ${summary(state.more).title}?`)(),
    go_on: () => resume((builds.find(({ id }) => id === state.unfinished) ?? builds[0]).id),
    forget: () => drop("builds", (builds.find(({ id }) => id === state.unfinished) ?? builds[0]).id, "Forget what was built? What stands in the room stays there.")(),
    again: () => resume(builds.find(({ record }) => record === state.build).id),
    build_other: () => {
      started = null;
      go("build", { build: "" });
    },
    new_project: doing("making a project", async () => {
      const title = valueOf("project_name").trim();
      if (!title) throw new Error("Give it a name first");
      const project = { id: store.newId(), title, rooms: [], at: Date.now() };
      await store.put("projects", project);
      fill("project_name", "");
      state.project = project.id;
    }),
  };
  for (const [name, run] of Object.entries(presser)) onClick(name, run);
  drawing.setUp();
  const { WINDOW_EVENT_SELECTED: on, WINDOW_EVENT_UNSELECTED: off } = oc.class("WindowEvent");
  for (const key of ["wired", "walls", "bots", "translate", "settings", "backup"]) {
    find(`${key}_box`).addEventListener(on, ext.guard(() => options[key] || (options[key] = true), key));
    find(`${key}_box`).addEventListener(off, ext.guard(() => options[key] && (options[key] = false), key));
    onClick(`${key}_box_label`, () => (options[key] = !options[key]));
  }
}
const member = doing("changing a project", async (project, id, on) => {
  const rooms = on ? [...project.rooms, id] : project.rooms.filter((each) => each !== id);
  const all = await Promise.all(rooms.map((each) => store.get("records", each)));
  await store.put("projects", { ...project, rooms, linked: linksBetween(all.filter(Boolean)) });
});

function open() {
  win ??= ext.ui.layout(layout());
  const fresh = !win.element;
  win.open();
  if (!win.element) return;
  if (fresh) {
    const [x, y] = ext.storage.get("place", [90, 30]);
    Object.assign(win.element, { x: Math.max(0, Math.min(x, innerWidth - 80)), y: Math.max(0, Math.min(y, innerHeight - 60)) });
    setUp();
  }
  look();
}
const toggle = () => (win?.isOpen ? win.close() : open());

state.watch(render);
work.watch(render);
drawing.shape.watch(render);
options.watch(() => {
  needs.at = 0;
  render();
});
ext.game.watch(render);
// The window makes way while a tile is picked in the room.
asking.watch(() => {
  if (asking.text) ext.ui.toast(`${asking.text}. Escape stops.`);
  if (win?.element) win.element.visible = !asking.text;
  render();
});
ext.listen(window, "keydown", (event) => event.key === "Escape" && asking.text && cancelTile());
ext.setInterval(() => {
  if (!win?.isOpen) return;
  if (work.busy) render();
  const place = [win.element.x, win.element.y];
  if (String(ext.storage.get("place", "")) !== String(place)) ext.storage.set("place", place);
}, 1000);

ext.ui.command([":roomtools", ":srt"], toggle);
ext.ui.command([";copy"], (name) => copyThis(name));
ext.ui.command([";section"], (name) => copyPart(name));
ext.ui.command([";paste"], doing("pasting", async () => {
  await look();
  const chosen = chosenOf("sections");
  if (!chosen) throw new Error("There is no section yet");
  await paste(chosen.id);
}));
ext.ui.command([";move"], move);
ext.ui.command([";pickup"], pickUp);
ext.ui.command([";pause"], () => pause(!work.paused));
ext.ui.command([";stop"], stop);
ext.ui.menu("Super Room Tools", open);
