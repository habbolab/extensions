const ext = oc.extension();
const { xml, INK, iconOf } = ext.parts;
const { node, background, container, label, action, well } = xml;

const CELL = 46;
const GAP = 2;
const FOOT = 30;

// A well of furni icons with pages. `cells` says how many fit, after xml() was built.
function furniGrid(name, pick) {
  let cells = 0;
  let shown = [];
  let page = 0;
  let listed = "";
  const cell = (x, y, at) =>
    node("region", { x, y, width: CELL, height: CELL, params: 17, style: 0, name: `${name}_${at}`, treshold: 0 },
      background(0, 0, CELL, CELL, "ff418db0", `${name}_${at}_on`, "", { visible: "false" }) + background(2, 2, CELL - 4, CELL - 4, "ffffffff", "") +
      node("bitmap", { x: 2, y: 2, width: CELL - 4, height: CELL - 4, params: 16, style: 0, name: `${name}_${at}_icon` }));
  return {
    xml(x, y, w, h) {
      const columns = Math.floor((w - 10 + GAP) / (CELL + GAP));
      const height = h - FOOT;
      const rows = Math.max(1, Math.floor((height - 10 + GAP) / (CELL + GAP)));
      cells = columns * rows;
      const [left, top] = [Math.floor((w - columns * (CELL + GAP) + GAP) / 2), Math.floor((height - rows * (CELL + GAP) + GAP) / 2)];
      return well(x, y, w, height, `${name}_well`,
        Array.from({ length: cells }, (_, at) => cell(left + (at % columns) * (CELL + GAP), top + Math.floor(at / columns) * (CELL + GAP), at)).join("") +
        container(0, 0, w, height, `${name}_none`, label(0, Math.floor(height / 2) - 9, w, 17, "", `${name}_empty`, { tint: INK.soft, size: 0 }), { visible: "false" })) +
        action(x, y + h - 24, 80, `${name}_back`, "Previous", "", 24) + label(x + 90, y + h - 20, w - 180, 17, "", `${name}_page`, { tint: INK.small }) + action(x + w - 80, y + h - 24, 80, `${name}_next`, "Next", "", 24);
    },
    setUp(view) {
      for (let at = 0; at < cells; at++) view.onClick(`${name}_${at}`, () => shown[at] && pick(shown[at]));
      view.onClick(`${name}_back`, () => page > 0 && (page--, view.render()));
      view.onClick(`${name}_next`, () => (page++, view.render()));
    },
    // `list` names what is shown: another list starts at its first page.
    draw(view, items, { chosen = null, list = "", empty = "Nothing found" } = {}) {
      if (list !== listed) page = 0;
      listed = list;
      const pages = Math.max(1, Math.ceil(items.length / cells));
      page = Math.min(page, pages - 1);
      shown = items.slice(page * cells, (page + 1) * cells);
      for (let at = 0; at < cells; at++) {
        const item = shown[at];
        view.show(`${name}_${at}`, Boolean(item));
        if (!item) continue;
        view.show(`${name}_${at}_on`, item.key === chosen);
        const frame = view.find(`${name}_${at}_icon`);
        const picture = iconOf(item, CELL - 4, () => view.render());
        frame.visible = Boolean(picture);
        // The client throws a picture away when another takes its place, and this one is kept for later.
        const drawn = picture ? `${item.file} ${item.revision}` : "";
        if (picture && view.pictures.get(`${name}_${at}`) !== drawn) frame.bitmap = picture.clone();
        view.pictures.set(`${name}_${at}`, drawn);
      }
      view.show(`${name}_none`, !shown.length);
      view.write(`${name}_empty`, shown.length ? "" : empty);
      const empties = view.find(`${name}_empty`);
      if (empties) empties.x = Math.max(0, Math.round((view.find(`${name}_none`).width - empties.width) / 2));
      view.write(`${name}_page`, items.length ? `${page + 1} of ${pages}, ${items.length.toLocaleString("en")} furni` : "");
      view.show(`${name}_back`, page > 0);
      view.show(`${name}_next`, page < pages - 1);
    },
  };
}

ext.parts = { ...ext.parts, furniGrid };
