const ext = oc.extension();
const { addCost, noCost } = ext.parts;
const NEVER = /^(poster$|post_it|nft_|bc_)/;
// A text the hotel never wrote.
const UNNAMED = /_.* name$/;
const NO_LINE = /^(testing|nft|buildersclub)/;
const BUILDERS_CLUB = 2147418112;

const idOf = (wall, typeId) => `${wall ? "w" : "f"} ${typeId}`;
const title = (line) => line.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());

// Every furni there is that can be collected, from the floor and wall lists of the client.
const furniOf = (floor = [], wall = []) =>
  [[floor, false], [wall, true]].flatMap(([list, on]) =>
    list.filter((data) => data.localizedName && !UNNAMED.test(data.localizedName) && !NEVER.test(data.className)).map((data) => ({
      key: idOf(on, data.id), name: data.fullName, title: data.localizedName, typeId: data.id, wall: on,
      line: data.furniLine ?? "", base: data.className.split("*")[0], tradeable: Boolean(data.tradeable),
    })));

const group = (items, keyOf, titleOf) => {
  const sets = new Map();
  for (const item of items) {
    const id = keyOf(item);
    if (!id) continue;
    const set = sets.get(id) ?? sets.set(id, { id, items: [] }).get(id);
    set.items.push(item);
  }
  return [...sets.values()].filter((set) => set.items.length > 1).map((set) => ({ ...set, title: titleOf(set) })).sort((a, b) => a.title.localeCompare(b.title));
};
const linesOf = (furni) => group(furni, ({ line }) => !NO_LINE.test(line) && line && `line ${line}`, ({ items }) => title(items[0].line));
// What the names of all colours end on: "Red Bench" and "Blue Bench" are a Bench.
const shared = (names) => {
  const words = names.map((name) => name.split(" ").reverse());
  let end = 0;
  while (end < words[0].length && words.every((each) => each[end] === words[0][end])) end++;
  return end ? words[0].slice(0, end).reverse().join(" ") : names[0];
};
// The same furni in other colours.
const coloursOf = (furni) => group(furni, ({ name, base, wall }) => name.includes("*") && `colours ${wall ? "w" : "f"} ${base}`, ({ items }) => shared(items.map((item) => item.title)));

// What you have: the inventory as it was read, and your own furni in the room you are in.
const ownedOf = (inventory, room, me) => {
  const owned = new Set(inventory);
  for (const item of [...(room?.furni ?? []), ...(room?.wallItems ?? [])])
    if (me > 0 && item.ownerId === me && item.id < BUILDERS_CLUB) owned.add(idOf(item.wall, item.typeId));
  return owned;
};
const haveOf = (items, owned) => items.filter((item) => owned.has(item.key)).length;

// Sets you are busy with come first, the nearest to complete on top, then the complete ones.
const ordered = (sets, owned) => {
  const rank = (set) => {
    const have = haveOf(set.items, owned);
    return have === set.items.length ? [1, 0] : have ? [0, have / set.items.length] : [2, 0];
  };
  return sets.map((set) => [set, rank(set)]).sort(([a, [group, part]], [b, [other, more]]) => group - other || more - part || a.title.localeCompare(b.title)).map(([set]) => set);
};

// What the missing furni of a list cost. prices: key to { cost, count, from }, or null when nobody sells it.
const billOf = (items, owned, prices) => {
  const bill = { missing: 0, unsold: 0, unknown: 0, priced: 0, cost: noCost() };
  for (const item of items) {
    if (owned.has(item.key)) continue;
    bill.missing++;
    const price = prices.get(item.key);
    if (price === undefined) bill.unknown++;
    else if (price === null) bill.unsold++;
    else {
      bill.priced++;
      addCost(bill.cost, price.cost);
    }
  }
  return bill;
};

ext.parts = { ...ext.parts, idOf, furniOf, linesOf, coloursOf, ownedOf, haveOf, ordered, billOf };
