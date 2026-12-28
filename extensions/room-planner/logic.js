const ext = oc.extension();

// Heights of planned furni, in the order they were put down: on the room as it is, and on each other.
// parts: [{ tiles: [[x, y]], size }], floor(x, y) is how high the room itself is there.
const stackHeights = (parts, floor) => {
  const tops = new Map();
  return parts.map(({ tiles, size }) => {
    const z = Math.max(...tiles.map(([x, y]) => Math.max(floor(x, y), tops.get(`${x} ${y}`) ?? 0)));
    for (const [x, y] of tiles) tops.set(`${x} ${y}`, z + size);
    return z;
  });
};

const POINTS = { 0: "duckets", 5: "diamonds" };
const addCost = (sum, { credits = 0, silver = 0, points = {} }, times = 1) => {
  sum.credits += credits * times;
  sum.silver += silver * times;
  for (const [type, amount] of Object.entries(points)) sum.points[type] = (sum.points[type] ?? 0) + amount * times;
  return sum;
};
const noCost = () => ({ credits: 0, silver: 0, points: {} });
const costText = ({ credits, silver, points }) => {
  const parts = [
    credits && `${credits.toLocaleString("en")} credits`,
    ...Object.entries(points).map(([type, amount]) => amount && `${amount.toLocaleString("en")} ${POINTS[type] ?? "points"}`),
    silver && `${silver.toLocaleString("en")} silver`,
  ].filter(Boolean);
  return parts.join(", ") || "0 credits";
};

// What a plan needs, what you have of it and what has to be bought.
//   own(item) is how many you have, offer(item) is { cost, count }, null when not sold, undefined when not known.
const tally = (items, own, offer) => {
  const kinds = new Map();
  for (const { name, wall } of items) {
    const key = `${wall ? "w" : "f"} ${name}`;
    const kind = kinds.get(key) ?? kinds.set(key, { key, name, wall: Boolean(wall), need: 0 }).get(key);
    kind.need++;
  }
  return [...kinds.values()].map((kind) => {
    const found = offer(kind);
    const have = Math.min(kind.need, own(kind));
    const missing = kind.need - have;
    const packs = missing && found ? Math.ceil(missing / found.count) : 0;
    return { ...kind, offer: found, have, packs, buy: packs ? missing : 0, unsold: found === null ? missing : 0, cost: packs ? addCost(noCost(), found.cost, packs) : noCost() };
  });
};
const totals = (rows) =>
  rows.reduce(
    (sum, row) => {
      for (const part of ["need", "have", "buy", "unsold"]) sum[part] += row[part];
      if (row.offer === undefined && row.need > row.have) sum.unknown += row.need - row.have;
      addCost(sum.cost, row.cost);
      return sum;
    },
    { need: 0, have: 0, buy: 0, unsold: 0, unknown: 0, cost: noCost() },
  );

ext.parts = { ...ext.parts, stackHeights, tally, totals, costText, noCost, addCost };
