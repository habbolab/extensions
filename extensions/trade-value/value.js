const ext = oc.extension();
const CREDIT_FURNI = /^CFC?_(\d+)/i;

// Numbered furni has a marketplace category of its own.
const marketOf = (item, data) => ({
  category: item.stuffData?.uniqueSerialNumber > 0 ? 3 : item.itemType === "I" ? 2 : 1,
  typeId: item.itemTypeId,
  ...(data?.className === "poster" && { extra: String(item.stuffData?.getLegacyString?.() ?? "") }),
});

// What one side offers, by kind. `describe(wall, typeId, item)` gives { className, name }.
const offerOf = ({ items = [], credits = 0, silver = 0, collectibles = 0 }, describe) => {
  const lines = new Map();
  let fromFurni = 0;
  for (const item of items) {
    const data = describe(item.itemType === "I", item.itemTypeId, item);
    const money = CREDIT_FURNI.exec(data?.className ?? "");
    if (money) {
      fromFurni += Number(money[1]);
      continue;
    }
    const serial = item.stuffData?.uniqueSerialNumber || 0;
    // Things that look alike but are not the same furni must not stand in for each other.
    const key = [item.itemType, item.itemTypeId, serial, item.stuffData?.getLegacyString?.() ?? ""].join(" ");
    const name = data?.name || `Furni ${item.itemTypeId}`;
    const line = lines.get(key) ?? lines.set(key, { key, name: serial ? `${name} #${serial}` : name, count: 0, market: marketOf(item, data) }).get(key);
    line.count++;
  }
  const money = (key, name, count) => count > 0 && { key, name, count };
  return [money("credits", "Credits", credits || fromFurni), money("silver", "Silver", silver), money("collectibles", "Collectibles", collectibles), ...lines.values()].filter(Boolean);
};

const words = ({ key, name, count }) => {
  if (key === "credits" || key === "silver") return `${count.toLocaleString("en")} ${key}`;
  return count > 1 ? `${name} x${count}` : name;
};

// priceOf(line) is what one is worth: a number, null when nobody knows, undefined while asking.
const totalOf = (lines, priceOf) => {
  const total = { value: 0, unpriced: 0, pending: 0 };
  for (const line of lines) {
    if (line.key === "credits") total.value += line.count;
    else {
      const each = line.market ? priceOf(line) : null;
      if (each === undefined) total.pending++;
      else if (each === null) total.unpriced += line.count;
      else total.value += each * line.count;
    }
  }
  return total;
};

// What `lines` has more of than `others`.
const beyond = (lines, others) =>
  [...lines.values()].map((line) => ({ ...line, count: line.count - (others.get(line.key)?.count ?? 0) })).filter((line) => line.count > 0);

// Follows the other side's offer. Taking anything out is remembered until it is marked as seen.
const watcher = () => {
  let offered = new Map();
  let now = new Map();
  let looked = null;
  return {
    // True when this list took something out of the one before.
    update(lines) {
      const next = new Map(lines.map((line) => [line.key, line]));
      const took = beyond(now, next).length > 0;
      if (took) looked ??= new Map(offered);
      for (const line of lines) if (line.count > (offered.get(line.key)?.count ?? 0)) offered.set(line.key, line);
      now = next;
      return took;
    },
    // { gone, came } since something was first taken out, or null.
    changes: () => looked && { gone: beyond(offered, now), came: beyond(now, looked) },
    seen() {
      offered = new Map(now);
      looked = null;
    },
  };
};

ext.parts = { ...ext.parts, offerOf, words, totalOf, watcher };
