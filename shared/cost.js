const ext = oc.extension();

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

ext.parts = { ...ext.parts, addCost, noCost, costText };
