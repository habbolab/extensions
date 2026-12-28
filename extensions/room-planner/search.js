const ext = oc.extension();
const NEVER = /^(poster$|post_it|nft_)/;
const MOST = 200;

// Every furni there is, to search in.
let all = [];
const allFurni = () => {
  const data = ext.game.engine?.sessionDataManager;
  if (all.length || !data) return all;
  const read = (list, wall) => (list ?? []).filter((each) => each.localizedName && !NEVER.test(each.className)).map((each) => ({ key: `${wall ? "w" : "f"} ${each.fullName}`, name: each.fullName, title: each.localizedName, typeId: each.id, wall }));
  all = [...read(data.getAllFloorItemDatas?.(), false), ...read(data.getAllWallItemDatas?.(), true)].sort((a, b) => a.title.localeCompare(b.title));
  return all;
};
const search = (words) => {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return [];
  const rank = ({ title, name }) => (title.toLowerCase() === wanted ? 0 : title.toLowerCase().startsWith(wanted) ? 1 : title.toLowerCase().includes(wanted) ? 2 : name.toLowerCase().includes(wanted) ? 3 : 4);
  return allFurni().map((item) => [rank(item), item]).filter(([at]) => at < 4).sort(([a], [b]) => a - b).slice(0, MOST).map(([, item]) => item);
};

ext.parts = { ...ext.parts, search };
