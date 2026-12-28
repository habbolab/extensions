const ext = oc.extension();
const { xml, INK, View, trade, history, totals, priceOf, seen, sides, changes, words, onStart, onEnd, onAlarm } = ext.parts;
const { about, table, menu, CARD } = xml;
const MENU = CARD + 8;
const LIST = CARD + 40;
const GAP = 6;

const state = ext.state({ show: "now", past: "" });
const number = (value) => value.toLocaleString("en");
const credits = ({ value, unpriced, pending, partial }) => `${number(value)} credits${pending ? " so far" : unpriced || partial ? " or more" : ""}`;
const earlierTrades = (count) => `${count || "No"} earlier trade${count === 1 ? "" : "s"}`;
const when = (at) => new Date(at).toLocaleDateString("en", { day: "numeric", month: "short" });
const lineValue = (line) => {
  if (line.key === "credits") return number(line.count);
  const each = line.market ? priceOf(line) : null;
  return each === undefined ? "Asking" : each === null ? "Unknown" : number(each * line.count);
};

const rows = () => {
  const { gone = [] } = changes() ?? {};
  const { mine, theirs } = sides();
  const of = (side, lines) => lines.map((line) => ({ ...line, side, id: `${side} ${line.key}` }));
  return [...of("Taken out", gone), ...of("They give", theirs), ...of("You give", mine)];
};

const verdict = ({ mine, theirs }) => {
  if (mine.pending || theirs.pending) return ["Asking prices", INK.grey];
  if (mine.unpriced || theirs.unpriced) return ["Not all prices known", INK.amber];
  const more = theirs.value - mine.value;
  if (!more) return [mine.value ? "Both sides are even" : "Nothing of value yet", INK.grey];
  return more > 0 ? [`You get ${number(more)} more`, INK.green] : [`You give ${number(-more)} more`, INK.red];
};

const current = (view) => {
  const total = totals();
  const change = changes();
  const list = (lines) => lines.map(words).join(", ");
  const [status, tone] = change ? ["They took something out", INK.red] : verdict(total);
  view.card("trade", {
    figure: trade.figure,
    title: trade.name,
    from: `They give ${credits(total.theirs)}`,
    status,
    tone,
    counts: change ? (change.gone.length ? `Out: ${list(change.gone)}` : "Taken out and put back") : `You give ${credits(total.mine)}`,
    line: change?.came.length ? `New: ${list(change.came)}` : change ? `You give ${credits(total.mine)}` : "",
    buttons: change ? [["Seen", seen]] : [],
  });
};

const past = () => history.toArray().filter((each) => !trade.open || each.id === trade.id).reverse();
// A row for every furni, so that no name is cut off.
const pastRows = (list) =>
  list.flatMap((each) => [["Gave", each.gave], ["Got", each.got]].flatMap(([side, furni]) => furni.map((name, at) => ({ at: each.at, id: `${each.at} ${side} ${at}`, side, name }))));
const earlier = (view, list) => {
  const rows = pastRows(list);
  const row = rows.find((each) => each.id === state.past) ?? rows[0];
  const picked = list.find((each) => each.at === row?.at) ?? list[0];
  view.tables.past.show(rows, row);
  if (!picked) return view.card("trade", { figure: trade.open ? trade.figure : "", title: trade.open ? trade.name : "No trades yet", status: trade.open ? "No earlier trades" : "", tone: INK.grey });
  view.card("trade", {
    figure: picked.id === trade.id ? trade.figure : ext.game.room?.users.find((user) => user.id === picked.id)?.figure,
    title: picked.name,
    from: new Date(picked.at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }),
    status: `Got ${credits(picked.get)}`,
    tone: INK.text,
    counts: `Gave ${credits(picked.give)}`,
  });
};

const pages = {
  trade: {
    xml: (w, h) => about(0, 0, w, "trade", "avatar") + menu(0, MENU, w, "show") + table(0, LIST, w, h - LIST, "offer") + table(0, LIST, w, h - LIST, "past"),
    setUp(view) {
      view.table("offer", [["Side", (row) => row.side, 0.22], ["Furni", words, 0.58], ["Value", lineValue, 0.2]], (row) => row.id);
      view.table("past", [["When", (row) => when(row.at), 0.18], ["Side", (row) => row.side, 0.14], ["Furni", (row) => row.name, 0.68]], (row) => row.id, (row) => (state.past = row.id));
      view.menu("show", () => (trade.open ? [["now", "This trade"], ["past", `Earlier with them (${past().length})`]] : [["now", "All trades"]]), state.ref("show"));
    },
    draw(view) {
      const now = trade.open && state.show === "now";
      view.show("offer_well", now);
      view.show("past_well", !now);
      if (now) {
        view.tables.offer.show(rows());
        current(view);
      } else earlier(view, past());
    },
  },
};

const view = new View({
  id: "trade-value",
  title: "Trade value",
  width: 440,
  height: 480,
  pages,
  head: () => ["Trade value", trade.open ? `With ${trade.name}` : earlierTrades(history.length)],
  watch: [trade, state, history],
  command: ":value",
  menu: "Trade value",
});

const tradeWindow = () => {
  const desktop = ext.ui.desktop();
  for (let at = 0; at < desktop.numChildren; at++) {
    const window = desktop.getChildAt(at);
    if (window.visible && window.findChildByTag?.("OTHER_USER_GRID")) return window;
  }
};
// Where it stands beside the window with the trade in it, or null when neither side has room.
const beside = (window) => {
  const right = window.x + window.width + GAP;
  const left = window.x - view.width - GAP;
  return right + view.width <= innerWidth ? right : left >= 0 ? left : null;
};
const openAt = (x, window) => {
  view.open();
  if (view.win?.element) Object.assign(view.win.element, { x, y: Math.max(0, Math.min(window.y, innerHeight - view.height)) });
};

let opened = false;
let soon = null;
// The client opens its trade window after this message, so wait for it. It never opens over the trade by itself.
const show = (tries = 10) => {
  soon = ext.setTimeout(() => {
    if (!trade.open) return;
    const window = tradeWindow();
    if (!window) return tries && show(tries - 1);
    const x = beside(window);
    if (x === null) return;
    opened ||= !view.isOpen;
    openAt(x, window);
  }, 200);
};
onStart(() => {
  Object.assign(state, { show: "now", past: "" });
  opened = false;
  soon?.();
  show();
});
onEnd(() => {
  if (opened) view.close();
  opened = false;
  state.show = "now";
});
// A warning opens it, over the trade when there is no other room.
onAlarm(() => {
  state.show = "now";
  const window = tradeWindow();
  if (view.isOpen || !window) view.open();
  else {
    opened = true;
    openAt(beside(window) ?? Math.max(0, innerWidth - view.width), window);
  }
  ext.ui.toast(`${trade.name} took something out of the trade`);
});

ext.parts = { ...ext.parts, view };
