const ext = oc.extension();
const { xml, INK, View, costText, closest, state, read, wantRead, pins, pinned, pin } = ext.parts;
const { about, field, menu, table, line, well, CARD } = xml;
const WHAT = CARD + 8;
const SEARCH = WHAT + 46;
const LIST = SEARCH + 32;
const MENU = 170;

const shown = ext.state({ find: "", kind: "", goal: 0 });
const texts = () => ext.ui.windowManager?.localization;
const badgeText = (code, what) => {
  const found = texts()?.[what]?.(code) ?? "";
  return found.startsWith("badge_") ? "" : found;
};
const nameOf = (goal) => badgeText(goal.code, "getBadgeName") || goal.group.replace(/([a-z])([A-Z])/g, "$1 $2");
const titleOf = (goal) => nameOf(goal).replace(/\s+[IVXL]+$/, "");
// The number in a description comes from a list the hotel sends at login. What it left out is what the achievement itself says.
const needs = (goal) => {
  if (texts() && !texts().getBadgePointLimit(goal.code)) texts().setBadgePointLimit(goal.code, goal.total);
  return badgeText(goal.code, "getBadgeDesc").replace(/%limit%/g, goal.total.toLocaleString("en"));
};
const kindOf = (kind) => texts()?.getLocalization?.(`quests.${kind}.name`, "") || kind.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());
const rewardOf = (goal) => (!goal.done && goal.reward > 0 ? costText({ credits: 0, silver: 0, points: { [goal.rewardType]: goal.reward } }) : "");
const toGo = (goal) => (goal.done ? "Done" : goal.need ? (goal.need - goal.have).toLocaleString("en") : "Hidden");
const progress = (goal) => (goal.done || !goal.need ? "" : `${goal.have.toLocaleString("en")} of ${goal.need.toLocaleString("en")}`);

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

const pen = document.createElement("canvas").getContext("2d");
// What an achievement needs, on two lines.
const wrap = (words, width) => {
  pen.font = "12px Ubuntu, sans-serif";
  const all = words.split(/\s+/);
  let fit = all.length;
  while (fit > 1 && pen.measureText(all.slice(0, fit).join(" ")).width * 1.05 > width) fit--;
  return [all.slice(0, fit).join(" "), all.slice(fit).join(" ")];
};

const goalsOf = (page) => {
  const all = [...(state.goals?.values() ?? [])];
  return page === "pinned" ? pins().map((id) => state.goals?.get(id)).filter(Boolean) : all.filter((goal) => goal.open && !goal.done);
};

const listPage = (page) => ({
  xml: (w, h) =>
    about(0, 0, w, page) + well(0, WHAT, w, 40, `${page}_what`, line(10, 4, w - 20, `${page}_needs`, { ink: INK.text }) + line(10, 20, w - 20, `${page}_more`, { ink: INK.text })) +
    field(0, SEARCH, w - MENU - 8, `${page}_find`, "Search") + menu(w - MENU, SEARCH, MENU, `${page}_kind`) + table(0, LIST, w, h - LIST, `${page}_list`),
  setUp(view) {
    view.table(`${page}_list`, [
      ["Achievement", titleOf, 0.36],
      ["Kind", (goal) => kindOf(goal.kind), 0.22],
      ["To go", toGo, 0.1],
      ["Reward", rewardOf, 0.22],
      ["Pin", (goal) => (pinned(goal.id) ? "Yes" : ""), 0.1],
    ], (goal) => goal.id, (goal) => (shown.goal = goal.id));
    view.menu(`${page}_kind`, () => [["", "All kinds"], ...[...new Set(goalsOf(page).map((goal) => goal.kind))].map((kind) => [kind, kindOf(kind)]).sort((a, b) => a[1].localeCompare(b[1]))], shown.ref("kind"));
    view.typed(`${page}_find`, (words) => (shown.find = words));
  },
  draw(view) {
    const all = goalsOf(page);
    const words = shown.find.trim().toLowerCase();
    const kind = all.some((goal) => goal.kind === shown.kind) ? shown.kind : "";
    const rows = all.filter((goal) => (!kind || goal.kind === kind) && `${titleOf(goal)} ${kindOf(goal.kind)} ${needs(goal)}`.toLowerCase().includes(words));
    rows.sort((a, b) => a.done - b.done || closest(a, b));
    const goal = rows.find((each) => each.id === shown.goal) ?? rows[0];
    view.tables[`${page}_list`].show(rows, goal);
    const [first, second] = goal ? wrap(needs(goal), view.w - 26) : ["", ""];
    view.write(`${page}_needs`, first);
    view.write(`${page}_more`, second, view.w - 26);
    const again = !state.busy && ["Read again", read];
    if (!state.goals) {
      view.card(page, { title: state.busy ? "Reading your achievements" : "Achievements not read", status: state.failed ? "The hotel did not answer" : "", tone: INK.amber, buttons: state.busy ? [] : [["Read", read]] });
    } else if (!goal) {
      view.card(page, { title: all.length ? "Nothing found" : page === "pinned" ? "Nothing pinned" : "All done", buttons: [again].filter(Boolean) });
    } else {
      view.card(page, {
        title: nameOf(goal),
        from: `${kindOf(goal.kind)}, level ${goal.level} of ${goal.levels}`,
        status: goal.done ? "Done" : goal.need ? `${toGo(goal)} to go` : "Progress is not shown",
        tone: goal.done ? INK.green : INK.amber,
        counts: progress(goal) && `${progress(goal)} on this level`,
        line: rewardOf(goal) && `Gives ${rewardOf(goal)}`,
        buttons: [[pinned(goal.id) ? "Unpin" : "Pin", () => pin(goal.id)], again].filter(Boolean),
      });
    }
    // After the card, which hides a picture it was not given.
    paint(view, `${page}_picture`, goal?.code);
  },
});

const view = new View({
  id: "achievement-planner",
  title: "Achievement planner",
  sections: [["next", "Closest"], ["pinned", "Pinned"]],
  pages: { next: listPage("next"), pinned: listPage("pinned") },
  head: (page) => (page === "next" ? ["Closest", state.goals ? `${goalsOf("next").length} open` : ""] : ["Pinned", `${pins().length} pinned`]),
  watch: [state, shown, ext.game],
  command: ":goals",
  menu: "Achievement planner",
});
const draw = view.draw.bind(view);
view.draw = () => {
  wantRead();
  draw();
};
ext.parts = { ...ext.parts, view };
