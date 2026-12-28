const ext = oc.extension();
const NEVER = /^(poster$|post_it|nft_)/;
const MOST = 200;
const POSTERS = 3000;

// Every furni there is, to search in. A poster is one furni with many pictures.
let all = [];
function allFurni() {
  const data = ext.game.engine?.sessionDataManager;
  if (all.length || !data) return all;
  const read = (list, wall) => (list ?? []).filter((each) => each.localizedName && !NEVER.test(each.className)).map((each) => ({ name: each.fullName, title: each.localizedName, typeId: each.id, wall }));
  const floor = read(data.getAllFloorItemDatas?.(), false);
  if (!floor.length) return all;
  const poster = data.getAllWallItemDatas?.().find((each) => each.className === "poster");
  const texts = ext.ui.windowManager?.localization;
  const posters = [];
  for (let id = 1; poster && id < POSTERS; id++) {
    const title = texts?.getLocalization(`poster_${id}_name`, "");
    if (title) posters.push({ name: "poster", title, typeId: poster.id, wall: true, poster: id });
  }
  all = [...floor, ...read(data.getAllWallItemDatas?.(), true), ...posters].sort((a, b) => a.title.localeCompare(b.title));
  return all.map((item) => Object.assign(item, { key: `${item.wall ? "w" : "f"} ${item.name} ${item.poster ?? ""}` }));
}
function search(words) {
  const wanted = words.trim().toLowerCase();
  if (!wanted) return allFurni().slice(0, MOST);
  const rank = ({ title, name }) => (title.toLowerCase() === wanted ? 0 : title.toLowerCase().startsWith(wanted) ? 1 : title.toLowerCase().includes(wanted) ? 2 : name.toLowerCase().includes(wanted) ? 3 : 4);
  return allFurni().map((item) => [rank(item), item]).filter(([at]) => at < 4).sort(([a], [b]) => a - b).slice(0, MOST).map(([, item]) => item);
}

ext.parts = { ...ext.parts, search };
