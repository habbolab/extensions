const ext = oc.extension();
const { offerOf, words, totalOf, watcher, lookup, known } = ext.parts;
const PAUSE = 700;
const SILENT = 3;
const MOST = 200;

const trade = ext.state({ open: false, id: 0, name: "", figure: "", version: 0, asking: false });
const history = ext.list("trades", { persist: true, max: MOST });
const none = () => ({ items: [], credits: 0, silver: 0, collectibles: 0 });
let raw = { mine: none(), theirs: none() };
let sides = { mine: [], theirs: [] };
let watch = watcher();
const unanswered = new Set();
let silent = 0;
const starts = [];
const ends = [];
const alarms = [];

const describe = (wall, typeId, item) => {
  const session = ext.game.engine?.sessionDataManager;
  const data = wall ? session?.getWallItemData(typeId) : session?.getFloorItemData(typeId);
  if (!data) return null;
  if (data.className !== "poster") return { className: data.className, name: data.localizedName };
  const poster = item.stuffData?.getLegacyString?.() ?? "";
  return { className: data.className, name: ext.ui.windowManager?.localization?.getLocalization(`poster_${poster}_name`, `Poster ${poster}`) };
};

const idOf = (market) => `${market.category}:${market.typeId}:${market.extra ?? ""}`;
const priceOf = (line) => {
  const found = known(line.market);
  // Anybody can ask any price for one, so only what it was sold for counts.
  if (found) return found.averagePrice || null;
  return unanswered.has(idOf(line.market)) || silent >= SILENT ? null : undefined;
};
const totals = () => ({ mine: totalOf(sides.mine, priceOf), theirs: totalOf(sides.theirs, priceOf) });

const changed = () => trade.version++;
const wait = () => new Promise((done) => ext.setTimeout(done, PAUSE));
// One question at a time, only about what is in the trade now.
async function askPrices() {
  if (trade.asking) return;
  trade.asking = true;
  try {
    while (trade.open) {
      const line = [...sides.theirs, ...sides.mine].find((each) => each.market && priceOf(each) === undefined);
      if (!line) break;
      const found = await lookup(line.market);
      silent = found ? 0 : silent + 1;
      if (!found) unanswered.add(idOf(line.market));
      changed();
      await wait();
    }
  } finally {
    trade.asking = false;
  }
}

function rebuild() {
  sides = { mine: offerOf(raw.mine, describe), theirs: offerOf(raw.theirs, describe) };
  const took = watch.update(sides.theirs);
  changed();
  if (took) for (const alarm of alarms) alarm();
  askPrices();
}

function begin(id) {
  const user = ext.game.room?.users.find((each) => each.id === id);
  raw = { mine: none(), theirs: none() };
  sides = { mine: [], theirs: [] };
  watch = watcher();
  unanswered.clear();
  silent = 0;
  Object.assign(trade, { open: true, id, name: user?.name ?? `User ${id}`, figure: user?.figure ?? "" });
  changed();
  for (const start of starts) start();
}
function end() {
  if (!trade.open) return;
  trade.open = false;
  changed();
  for (const each of ends) each();
}

function record() {
  if (!trade.open) return;
  const { mine, theirs } = totals();
  const listed = (lines) => lines.map(words);
  const worth = ({ value, unpriced, pending }) => ({ value, partial: Boolean(unpriced || pending) });
  history.push({ at: Date.now(), id: trade.id, name: trade.name, gave: listed(sides.mine), got: listed(sides.theirs), give: worth(mine), get: worth(theirs) });
}

const onList = (values) => {
  if (!trade.open) return;
  const me = ext.game.me?.id;
  const first = { items: values.firstUserItemArray, credits: values.firstUserNumCredits };
  const second = { items: values.secondUserItemArray, credits: values.secondUserNumCredits };
  const [mine, theirs] = values.firstUserID === me ? [first, second] : [second, first];
  Object.assign(raw.mine, mine);
  Object.assign(raw.theirs, theirs);
  rebuild();
};

// Only reading: nothing here is ever sent to the trade.
ext.packets.intercept("in", "TradingOpen", ({ values }) => {
  const me = ext.game.me?.id;
  if (me) begin(values.userID === me ? values.otherUserID : values.userID);
});
ext.packets.intercept("in", "TradingItemList", ({ values }) => onList(values));
ext.packets.intercept("in", "TradeSilverSet", ({ values }) => {
  if (!trade.open) return;
  raw.mine.silver = values.playerSilver;
  raw.theirs.silver = values.otherPlayerSilver;
  rebuild();
});
ext.packets.intercept("in", "TradeNftAssets", ({ values }) => {
  if (!trade.open) return;
  raw.mine.collectibles = values.myItems?.length ?? 0;
  raw.theirs.collectibles = values.theirItems?.length ?? 0;
  rebuild();
});
ext.packets.intercept("in", "TradingCompleted", () => {
  record();
  end();
});
ext.packets.intercept("in", ["TradingClose", "CloseConnection", "RoomReady"], end);
ext.on("disconnect", end);

const seen = () => {
  watch.seen();
  changed();
};

ext.parts = {
  ...ext.parts, trade, history, totals, priceOf, seen,
  sides: () => sides,
  changes: () => watch.changes(),
  onStart: (run) => starts.push(run),
  onEnd: (run) => ends.push(run),
  onAlarm: (run) => alarms.push(run),
};
