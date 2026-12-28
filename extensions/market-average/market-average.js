const ext = oc.extension();
const { lookup, line, FLOOR, WALL } = ext.parts;
const LIMITED = 3;
const SPACER_COLOR = 0xff333333;
let looked = 0;
let stand = null;

const { node, variable } = ext.ui.xml;
const SPACER = node("container", { width: 170, height: 1, params: 16, style: 0, name: "market_spacer", background: "true" });
const TEXT = node("text", { width: 170, height: 13, params: 16, style: 0, name: "market_text" }, "",
  variable("antialias_type", "advanced", "String") + variable("auto_size", "left", "String") + variable("text_color", "0xffffff", "hex") + variable("word_wrap", "true", "Boolean"));

const show = (view, text) => {
  const list = view._infostandElementList;
  if (!list) return;
  stand = view;
  let [spacer, field] = [list.getListItemByName("market_spacer"), list.getListItemByName("market_text")];
  if (!field) {
    if (!text) return;
    [spacer, field] = [ext.ui.build(SPACER), ext.ui.build(TEXT)];
    const at = list.getListItemIndex(view._border?.findChildByName("furni_details_spacer"));
    list.addListItemAt(field, at >= 0 ? at : list.numListItems);
    list.addListItemAt(spacer, at >= 0 ? at : list.numListItems - 1);
  }
  spacer.color = view._border?.findChildByName("owner_spacer")?.color ?? SPACER_COLOR;
  spacer.visible = field.visible = Boolean(text);
  field.text = text;
  field.height = text ? field.textHeight + 5 : 0;
  view.updateWindow();
};

ext.own(() => {
  const list = stand?._infostandElementList;
  for (const name of ["market_text", "market_spacer"]) {
    const item = list?.getListItemByName(name);
    if (item) list.removeListItem(item)?.dispose?.();
  }
  stand?.updateWindow();
});

ext.wrap("InfoStandFurniView", "update", function (next, data, ...args) {
  const result = next(data, ...args);
  // The client fills the same data again for the next furni.
  const look = ++looked;
  show(this, "");
  if (data?.tradeable && data.classId > 0 && !data.isNft) {
    const view = this;
    const category = data.stuffData?.uniqueSerialNumber > 0 ? LIMITED : data.isWallItem ? WALL : FLOOR;
    lookup({ category, typeId: data.classId }).then((found) => {
      if (look === looked && found) show(view, line(found));
    });
  }
  return result;
});
