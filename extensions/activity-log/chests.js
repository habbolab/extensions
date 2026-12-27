const ext = oc.extension();
const { store, record } = ext.parts;
const { log, listen, know, me, here, nameOfFurni, state } = record;

const SETTLE = 1500;
const JUST = 4000;
const CLOCKS = 15_000;
const KEPT = 200;
const REWARD = 2;
const FURNI = 1;

// How full a chest was the last time it was seen, by hotel and number.
const last = ext.state({ chests: {} }, { persist: true });
const chests = new Map();
const contents = new Map();
let mine = null;
let adding = 0;
let trade = null;

const amountOf = (number, coins) => `${number.toLocaleString("en")} ${coins ? (number === 1 ? "credit" : "credits") : "furni"}`;
const sinceOf = (at) => ext.parts.ago(at).replace(/^now$/, "just before");
const nameOf = (id) => chests.get(id)?.name || "a chest";
const keyOf = (id) => `${store.account?.server ?? ""}:${id}`;
const countKinds = (items) => {
  const kinds = {};
  for (const { type } of items) {
    const name = nameOfFurni(type.typeId, type.isWallItem);
    kinds[name] = (kinds[name] ?? 0) + 1;
  }
  return kinds;
};
const listOf = (kinds) => Object.entries(kinds).map(([name, many]) => (many > 1 ? `${many} ${name}` : name)).join(", ");
const remember = (id, now) => {
  const { [keyOf(id)]: before, ...others } = last.chests;
  last.chests = { ...Object.fromEntries(Object.entries(others).slice(1 - KEPT)), [keyOf(id)]: { ...before, ...now } };
};

// What is in a chest is told in more ways at once: as a number on the chest, and in full while it is open. The one that says most is kept.
let changes = [];
const told = [];
function change(id, by, more) {
  if (!by) return;
  changes.push({ id, by, at: Date.now(), room: here.room, name: nameOf(id), own: mine?.at > Date.now() - JUST && mine.id === id, ...more });
  if (changes.length === 1) ext.setTimeout(settle, SETTLE);
}
function settle() {
  const news = changes;
  changes = [];
  for (const { id, by, at, room, name, own, coins, text } of news) {
    if (!text && news.some((other) => other.id === id && other.text)) continue;
    const same = told.findIndex((each) => each.by === by && Math.abs(each.at - at) < JUST);
    if (same >= 0) {
      told.splice(same, 1);
      continue;
    }
    // Who it was is not said, unless it was the player.
    log(by > 0 ? "chestin" : "chestout", { user: own ? me() : undefined, own, at, room, text: `${text ?? amountOf(Math.abs(by), coins)}, ${name}`, data: { chest: id, amount: Math.abs(by) } });
  }
}

// The number on a chest
const readChest = (id, type, data, isNew) => {
  const count = data?.getValue?.("contents_count");
  if (count == null || count === "") return;
  const known = chests.get(id);
  const classId = type ?? known?.type;
  const coins = /coin/.test(ext.game.engine?.sessionDataManager?.getFloorItemData?.(classId)?.className ?? "");
  const now = { type: classId, coins, count: Number(count), name: data.getValue("chest_name") || (classId ? nameOfFurni(classId) : "") };
  chests.set(id, now);
  const before = last.chests[keyOf(id)];
  if (known && !isNew) change(id, now.count - known.count, { coins });
  else if (before?.count != null && before.count !== now.count) {
    const more = now.count - before.count;
    log("chest", { text: `${amountOf(now.count, coins)} in ${now.name}, ${Math.abs(more).toLocaleString("en")} ${more > 0 ? "more" : "less"} than ${sinceOf(before.at)}`, data: { chest: id } });
  }
  if (before?.count !== now.count || !known) remember(id, { count: now.count, at: Date.now() });
};
listen("RoomReady", () => {
  chests.clear();
  contents.clear();
});
listen("Objects", (values) => {
  for (let at = 0; at < (values.getObjectCount?.() ?? 0); at++) {
    const { id, type, data } = values.getObject(at);
    readChest(id, type, data, true);
  }
});
listen(["ObjectAdd", "ObjectUpdate"], ({ data: item }, { name }) => item && readChest(item.id, item.type, item.data, name === "ObjectAdd"));
listen("ObjectDataUpdate", ({ id, data }) => readChest(Number(id), null, data));
listen("ObjectsDataUpdate", (values) => {
  for (let at = 0; at < (values.objectCount ?? 0); at++) {
    const { id, data } = values.getObjectData(at);
    readChest(id, null, data);
  }
});

// A chest that is open
function opened(id, coins, count, kinds) {
  const before = last.chests[keyOf(id)];
  const differ = [];
  for (const name of new Set([...Object.keys(kinds ?? {}), ...Object.keys(before?.kinds ?? {})])) {
    const more = (kinds?.[name] ?? 0) - (before?.kinds?.[name] ?? 0);
    if (more) differ.push(`${Math.abs(more)} ${name} ${more > 0 ? "more" : "less"}`);
  }
  log("chest", { text: `${amountOf(count, coins)} in ${nameOf(id)}${before?.kinds && differ.length ? `, since ${sinceOf(before.looked)}: ${differ.join(", ")}` : ""}`, own: true, data: { chest: id } });
  remember(id, { count, at: Date.now(), ...(kinds && { kinds, looked: Date.now() }) });
}
const loading = new Map();
listen("ItemsChestContentsChunk", ({ chestId, fragmentNo, totalFragments, storageChunk }) => {
  if (fragmentNo === 0) loading.set(chestId, new Map());
  const items = loading.get(chestId);
  if (!items) return;
  for (const item of storageChunk ?? []) items.set(item.inventoryId, item);
  if (fragmentNo < totalFragments - 1) return;
  loading.delete(chestId);
  contents.set(chestId, items);
  opened(chestId, false, items.size, countKinds(items.values()));
});
listen("ItemsChestContentsUpdated", ({ chestId, removedIds, addedStorage }) => {
  const items = contents.get(chestId);
  if (!items) return;
  const gone = [...(removedIds ?? [])].map((id) => items.get(id)).filter(Boolean);
  const come = [...(addedStorage ?? [])].filter(({ inventoryId }) => !items.has(inventoryId));
  for (const { inventoryId } of gone) items.delete(inventoryId);
  for (const item of come) items.set(item.inventoryId, item);
  change(chestId, -gone.length, { text: listOf(countKinds(gone)) });
  change(chestId, come.length, { text: listOf(countKinds(come)) });
  if (gone.length || come.length) remember(chestId, { count: items.size, at: Date.now(), kinds: countKinds(items.values()), looked: Date.now() });
});
listen("CoinsChestContents", ({ chestId, coins, isUpdate }) => {
  const before = contents.get(chestId);
  contents.set(chestId, coins);
  if (!isUpdate) return opened(chestId, true, coins);
  if (before == null) return;
  change(chestId, coins - before, { text: amountOf(Math.abs(coins - before), true) });
  remember(chestId, { count: coins, at: Date.now() });
});

// What the player does
ext.packets.intercept("out", ["WithdrawItemsFromChest", "WithdrawCoinsFromChest", "WithdrawAllFromChest"], ({ args: [id] }) => (mine = { id, at: Date.now() }));
ext.packets.intercept("out", "StartAddingToChest", ({ args: [id] }) => (adding = id));
const sideOf = (items, credits) => {
  const text = [listOf(countKinds((items ?? []).map((item) => ({ type: { typeId: item.itemTypeId, isWallItem: item.itemType === "I" } })))), credits && amountOf(credits, true)].filter(Boolean).join(", ");
  return { text, furni: items?.length ?? 0, credits: credits ?? 0 };
};
listen("WiredTradeInitiate", () => (trade = null));
listen("WiredTradeCancelled", () => {
  trade = null;
  adding = 0;
});
listen("WiredTradeItemsUpdate", ({ tradingItems }) => {
  if (!tradingItems) return;
  const first = sideOf(tradingItems.firstUserItemArray, tradingItems.firstUserNumCredits);
  const second = sideOf(tradingItems.secondUserItemArray, tradingItems.secondUserNumCredits);
  trade = tradingItems.firstUserID === me()?.id ? [first, second] : [second, first];
});
listen("WiredTradeCompleted", () => {
  const [given, got] = trade ?? [];
  const id = adding;
  trade = null;
  adding = 0;
  for (const [type, side, way] of [["chestin", given, 1], ["chestout", got, -1]]) {
    if (!side?.text) continue;
    for (const amount of [side.furni, side.credits]) if (amount) told.push({ by: amount * way, at: Date.now() });
    log(type, { user: me(), own: true, text: id ? `${side.text}, ${nameOf(id)}` : side.text, data: { amount: side.furni || side.credits, ...(id && { chest: id }) } });
  }
  told.splice(0, told.length - 20);
});
const sumOf = (nodes, kind) => nodes.reduce((sum, { type, amount }) => sum + (type === kind ? amount : 0), 0);
listen("WiredTransactionSuccess", ({ contents: result }) => {
  if (result?.transactionSuccessTypeId !== REWARD) return;
  const nodes = [...(result.rewardContents?.nodes ?? [])];
  for (const { amount } of nodes) told.push({ by: -amount, at: Date.now() });
  const got = nodes.map(({ type, amount, itemType }) => (type === FURNI ? `${amount > 1 ? `${amount} ` : ""}${nameOfFurni(itemType.typeId, itemType.isWallItem)}` : amountOf(amount, true)));
  log("chestout", { user: me(), own: true, text: [got.join(", ") || "A reward", result.rewardText].filter(Boolean).join(", "), data: { amount: sumOf(nodes, FURNI) || sumOf(nodes, 0) } });
});

// The list of the hotel, when the player opens it. It says who, also of what was recorded without a name.
const timeOf = (stamp) => (Number(stamp) < 1e12 ? Number(stamp) * 1000 : Number(stamp));
const WAYS = [["chestin", "deposit", "depositedFurnis"], ["chestout", "withdraw", "withdrawnFurnis"]];
async function transaction(info, chest, details) {
  const at = timeOf(info.timestamp);
  const user = { kind: "user", id: info.userId, name: info.userName };
  if (info.userId > 0 && !store.person(`user:${info.userId}`)) know(user, at);
  for (const [type, way, all] of WAYS) {
    const [furni, credits] = [info[`${way}FurniCount`], info[`${way}CoinsCount`]];
    if (!furni && !credits) continue;
    const key = `chest:${info.transactionId}:${type}`;
    const names = details && listOf(Object.fromEntries(details[all].getKeys().map((item) => [nameOfFurni(item.typeId, item.isWallItem), details[all].getValue(item)])));
    const what = [names ? names + (details.isIncompleteData ? " and more" : "") : furni && amountOf(furni), credits && amountOf(credits, true)].filter(Boolean).join(", ");
    const textFor = (id) => (id ? `${what}, ${nameOf(id)}` : what);
    const isIt = ({ key: other, type: kind, data }) => other === key || (!other && kind === type && data?.amount === (furni || credits) && (!chest || !data.chest || data.chest === chest));
    const { rows } = await store.read(store.account.id, { after: at - CLOCKS, before: at + CLOCKS, limit: 50, test: isIt });
    const known = rows.find((event) => event.key === key) ?? rows[0];
    const own = info.userId === me()?.id;
    if (!known) log(type, { user, own, at, key, room: info.flatId, text: textFor(chest), data: chest ? { chest } : undefined });
    else if (!known.key || names) await store.change(known, { key, who: `user:${info.userId}`, name: info.userName, own, ...(names && { text: textFor(known.data?.chest) }) });
  }
}
let turn = Promise.resolve();
const inTurn = (work) => (turn = turn.then(() => store.account && state.on && work()).catch((error) => ext.fail(error, "the list of a chest")));
listen("WiredTransactionLogList", ({ logs }) => {
  const [chest, list] = [logs?.logListType === 0 ? Number(logs.logListId) : 0, [...(logs?.logs ?? [])]];
  inTurn(async () => {
    for (const info of list) await transaction(info, chest);
  });
});
listen("WiredTransactionLogDetails", ({ details }) => details && inTurn(() => transaction(details.transactionInfo, details.chestIds.length === 1 ? details.chestIds[0] : 0, details)));

// Notes of the hotel, for who switched them on for a chest.
const NOTES = { donation: ["chestin", "Something"], someone_withdraws: ["chestout", "Something"], chest_wired_transaction: ["chest", "Changed by wired"], chest_full: ["chest", "Full"], chest_empty: ["chest", "Empty"], earnings: ["chest", "Full, the rest went to you"] };
record.notes.push(({ type, parameters }) => {
  const [kind, text] = NOTES[/^wired_chests\.(\w+)$/.exec(type)?.[1]] ?? [];
  if (!kind) return false;
  const name = parameters?.getValue?.("user_name") || undefined;
  log(kind, { name, text: [text, parameters?.getValue?.("chest_name")].filter(Boolean).join(", "), room: null });
  return true;
});
