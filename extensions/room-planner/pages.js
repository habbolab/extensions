const ext = oc.extension();
const { xml, INK, View, cut, search, prices, offerOf, askPrices, paint, draft, saved, planState, stock, readStock, show, hide, hold, move, release, rotate, remove, pickPlanned, clear, save, load, buildPlan, shopping, totals, costText, work, stop, roomId, roomName, rights, titleOf, furni, wallFurni } = ext.parts;
const { about, field, table, action, CARD } = xml;

const BUTTON = CARD + 8;
const LIST = CARD + 44;
const state = ext.state({ find: "", name: "", plan: "" });

const many = (count, word = "furni") => `${count.toLocaleString("en")} ${word}${count === 1 || word === "furni" ? "" : "s"}`;
const itemOf = ({ name, wall }) => ({ key: `${wall ? "w" : "f"} ${name}`, name, wall, title: titleOf(name, wall), typeId: (wall ? wallFurni : furni)(name)?.id });
const priceOf = (offer) => (offer === undefined ? "" : offer ? `${costText(offer.cost)}${offer.count > 1 ? ` for ${offer.count}` : ""}` : "Not sold");
const planned = ({ name, wall }) => draft.filter((each) => each.name === name && Boolean(each.wall) === wall).length;
const ownedOf = (item) => stock.items && (stock.items[item.key]?.length ?? 0);
const spot = (item) => (item.wall ? "Wall" : `${item.x}, ${item.y}`);

// Runs what a button asks for, and says why when it can not.
const act = (run) => ext.guard(async () => {
  try {
    await run();
  } catch (error) {
    ext.ui.toast(error.message);
  }
}, "a button");

// Prices and the inventory are asked for once, when something on screen needs them.
let asking = false;
let readFailed = false;
const wanted = (items) => {
  if (asking || work.busy || !ext.game.ready || items.every((item) => offerOf(item) !== undefined)) return;
  asking = true;
  askPrices(items).then(() => (asking = false), () => ext.setTimeout(() => (asking = false), 10_000));
};
const refresh = act(async () => {
  readFailed = false;
  try {
    await readStock();
  } catch (error) {
    readFailed = true;
    throw error;
  }
});
let reading = false;
const wantStock = () => {
  if (reading || readFailed || stock.items || work.busy || !ext.game.ready) return;
  reading = true;
  Promise.resolve(refresh()).finally(() => (reading = false));
};

const pages = {};
pages.furni = {
  xml: (w, h) => about(0, 0, w, "furni") + field(0, BUTTON, w, "find", "Search") + table(0, LIST, w, h - LIST, "found"),
  setUp(view) {
    view.table("found", [
      ["Furni", (item) => item.title, 0.56],
      ["On", (item) => (item.wall ? "Wall" : "Floor"), 0.14],
      ["Price", (item) => priceOf(offerOf(item)), 0.3],
    ], (item) => item.key, (item) => {
      release();
      planState.found = item;
    });
    view.typed("find", (words) => (state.find = words));
  },
  draw(view) {
    const { held } = planState;
    const item = held ? itemOf(held) : planState.found;
    if (state.find !== this.find) [this.find, this.rows] = [state.find, search(state.find)];
    view.tables.found.show(this.rows, this.rows.find((each) => each.key === item?.key));
    if (item) wanted([item]);
    const offer = item && offerOf(item);
    const owned = item && ownedOf(item);
    view.card("furni", !item ? { title: "No furni picked" } : {
      title: item.title,
      from: item.wall ? "Wall item" : "Floor item",
      status: offer === undefined ? "Asking the price" : priceOf(offer),
      tone: offer ? INK.green : INK.grey,
      counts: `${many(planned(item))} in the plan`,
      line: held ? (held.from ? "Moving" : "Placing") : owned === null ? "" : `You have ${owned}`,
      buttons: [
        held ? ["Stop", release] : ["Place", act(() => hold(item))],
        held && !held.wall && ["Turn", act(rotate)],
      ].filter(Boolean),
    });
    paint(view, "furni_picture", item);
  },
};

pages.plan = {
  xml: (w, h) => about(0, 0, w, "piece") + action(0, BUTTON, 140, "show_plan", "Show in room", "", 28) + action(148, BUTTON, 100, "clear_plan", "Clear", "", 28) + table(0, LIST, w, h - LIST, "planned"),
  setUp(view) {
    view.table("planned", [
      ["Furni", (item) => titleOf(item.name, item.wall), 0.48],
      ["Tile", spot, 0.14],
      ["Price", (item) => priceOf(offerOf(item)), 0.38],
    ], (item) => item.id, (item) => {
      release();
      pickPlanned(item.id);
    });
    view.onClick("show_plan", act(() => (planState.room ? hide() : show())));
    view.onClick("clear_plan", act(async () => {
      if (draft.length && (await ext.ui.confirm(`Take all ${many(draft.length)} out of the plan?`, { yes: "Clear" }))) clear();
    }));
  },
  draw(view) {
    const items = [...draft];
    const piece = draft.find((each) => each.id === planState.picked);
    const { held } = planState;
    view.tables.planned.show(items, piece);
    view.write("show_plan", planState.room ? "Hide" : "Show in room");
    view.show("show_plan", items.length > 0 && !work.busy);
    view.show("clear_plan", items.length > 0 && !work.busy);
    wanted(items);
    const shownItem = held ? itemOf(held) : piece && itemOf(piece);
    view.card("piece", held ? {
      title: shownItem.title,
      from: held.from ? "Moving" : "Placing",
      buttons: [["Stop", release], !held.wall && ["Turn", act(rotate)]].filter(Boolean),
    } : piece ? {
      title: shownItem.title,
      from: piece.wall ? "Wall item" : "Floor item",
      status: priceOf(offerOf(piece)),
      tone: offerOf(piece) ? INK.green : INK.grey,
      counts: piece.wall ? "On the wall" : `Tile ${spot(piece)}`,
      line: planState.room ? "" : "Not shown",
      buttons: [["Move", act(() => move(piece))], !piece.wall && planState.room && ["Turn", act(rotate)], ["Remove", act(() => remove(piece.id))]].filter(Boolean),
    } : {
      title: items.length ? many(items.length) : "Nothing planned",
      status: items.length ? (planState.room ? "Shown on your screen only" : "Not shown") : "",
      tone: planState.room ? INK.green : INK.grey,
    });
    paint(view, "piece_picture", shownItem || null);
  },
};

const progress = () => (work.busy ? `Placing ${Math.min(work.done + 1, work.total)} of ${work.total}` : work.note);
pages.shopping = {
  xml: (w, h) => about(0, 0, w, "shop", "none") + table(0, CARD + 8, w, h - CARD - 8, "needed"),
  setUp(view) {
    view.table("needed", [
      ["Furni", (row) => titleOf(row.name, row.wall), 0.26],
      ["Plan", (row) => row.need, 0.08],
      ["Have", (row) => (stock.items ? row.have : ""), 0.08],
      ["Buy", (row) => (stock.items ? row.buy : ""), 0.08],
      ["Each", (row) => priceOf(row.offer), 0.25],
      ["Together", (row) => (stock.items && row.packs ? costText(row.cost) : ""), 0.25],
    ], (row) => row.key);
  },
  draw(view) {
    const rows = shopping(stock.items);
    const sum = totals(rows);
    view.tables.needed.show(rows);
    if (draft.length) {
      wantStock();
      wanted([...draft]);
    }
    const ready = stock.items && !sum.unknown;
    const problem = work.problems.at(-1);
    const stopOrBuild = work.busy ? ["Stop", stop] : ready && sum.have + sum.buy > 0 && planState.room === roomId() && rights() && ["Buy and build", act(buildPlan)];
    view.card("shop", !draft.length && !work.busy ? { title: "Nothing planned", status: work.note, tone: work.failed ? INK.red : INK.green } : {
      title: ready ? costText(sum.cost) : readFailed ? "Inventory not read" : "Asking",
      from: `${many(draft.length)} in the plan${stock.items ? `, you have ${sum.have}, ${sum.buy} to buy` : ""}`,
      status: progress() || (!ext.game.room ? "Not in a room" : !rights() ? "No rights in this room" : planState.room !== roomId() ? "Plan not shown in this room" : roomName()),
      tone: work.failed ? INK.red : work.busy || (rights() && !work.note) ? INK.green : INK.grey,
      counts: sum.unsold ? `${many(sum.unsold)} not sold` : "",
      line: problem ? `${work.problems.length} not placed, ${problem.what}: ${problem.why}` : "",
      buttons: [stopOrBuild || null, !work.busy && ["Refresh", refresh]],
    });
  },
};

pages.saved = {
  xml: (w, h) => about(0, 0, w, "kept", "none") + field(0, BUTTON, w - 148, "plan_name", "Name") + action(w - 140, BUTTON, 140, "save_plan", "Save plan", "green", 28) + table(0, LIST, w, h - LIST, "plans"),
  setUp(view) {
    view.table("plans", [
      ["Plan", (plan) => plan.name, 0.34],
      ["Furni", (plan) => plan.items.length, 0.1],
      ["Made in", (plan) => plan.room, 0.36],
      ["Saved", (plan) => new Date(plan.time).toLocaleDateString(), 0.2],
    ], (plan) => plan.name, (plan) => {
      state.plan = plan.name;
      view.fill("plan_name", plan.name);
      view.show("plan_name_hint", false);
    });
    view.typed("plan_name", (words) => (state.name = words));
    view.onClick("save_plan", act(() => {
      const name = view.valueOf("plan_name");
      if (!draft.length) throw new Error("Nothing planned");
      if (!save(name)) throw new Error("Give the plan a name");
      state.plan = name.trim();
    }));
  },
  draw(view) {
    const plan = saved.find((each) => each.name === state.plan);
    view.tables.plans.show([...saved], plan);
    view.card("kept", !plan ? { title: saved.length ? "No plan picked" : "No plans saved" } : {
      title: plan.name,
      from: many(plan.items.length),
      status: plan.room,
      tone: INK.grey,
      counts: new Date(plan.time).toLocaleString(),
      buttons: [
        ["Load", act(async () => {
          const unsaved = draft.length && !saved.find((each) => JSON.stringify(each.items) === JSON.stringify([...draft]));
          if (unsaved && !(await ext.ui.confirm(`Replace the plan of ${many(draft.length)} that is not saved?`, { yes: "Load" }))) return;
          load(plan);
          view.go("plan");
        })],
        ["Delete", act(async () => {
          if (await ext.ui.confirm(`Delete the plan ${plan.name}?`, { yes: "Delete" })) saved.remove((each) => each.name === plan.name);
        })],
      ],
    });
  },
};

const view = new View({
  id: "room_planner",
  title: "Room planner",
  sections: [["furni", "Furni"], ["plan", "Plan"], ["shopping", "Shopping"], ["saved", "Saved"]],
  pages,
  head: (page) => ({
    furni: ["Furni", state.find.trim() ? many(pages.furni.rows?.length ?? 0, "result") : ""],
    plan: ["Plan", draft.length ? many(draft.length) : ""],
    shopping: ["Shopping", work.busy ? "Building" : draft.length ? many(draft.length) : ""],
    saved: ["Saved", saved.length ? many(saved.length, "plan") : ""],
  })[page],
  foot: () => [ext.game.room ? roomName() : "No room", !ext.game.room ? "" : rights() ? "You can build here" : "Only on your screen here"],
  watch: [state, planState, draft, saved, stock, prices, work, ext.game],
  command: ":plan",
  menu: "Room planner",
});
view.redraw = () => view.render();
ext.parts = { ...ext.parts, view };
