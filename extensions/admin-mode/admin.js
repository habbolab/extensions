(() => {
  const ext = oc.extension();
  const line = (...parts) => parts.filter((part) => part !== "" && part != null).join("   ");
  const where = (thing) => (thing && thing.x != null ? `x ${thing.x}  y ${thing.y}  z ${Number(thing.z).toFixed(2)}  dir ${thing.dir}` : "");
  const fit = (field) => {
    field.visible = true;
    field.height = field.textHeight + 5;
  };

  const nameOfProduct = (code) => {
    const data = ext.game.engine?.sessionDataManager;
    const [base, color = 0] = code.split("*");
    const furni = data?.getFloorItemDataByName?.(base, Number(color)) ?? data?.getWallItemDataByName?.(base, Number(color));
    return data?.getProductData?.(code)?.name || furni?.localizedName || "";
  };
  // What the hotel sent along with a gift. It leaves out what you may not know.
  const gift = (data) => {
    const read = (key) => data?.getValue?.(key)?.trim() ?? "";
    const [code, from, text] = ["PRODUCT_CODE", "PURCHASER_NAME", "MESSAGE"].map(read);
    const name = code && nameOfProduct(code);
    return [code && `gift ${name ? `${name} (${code})` : code}`, from && `from ${from}`, text && `"${text}"`];
  };

  ext.wrap("InfoStandFurniView", "showAdFurnitureDetails", function (next, ...args) {
    const result = next(...args);
    const data = this._data;
    const field = this._border?.findChildByName("furni_details_text");
    if (!data || !field) return result;
    const item = ext.game.room?.item(data.id);
    const spacer = this._border.findChildByName("furni_details_spacer");
    if (spacer) spacer.visible = true;
    field.caption = [
      line(`id ${data.id}`, `type ${data.classId}`, item?.className),
      line(where(item), item?.state != null ? `state ${item.state}` : ""),
      data.ownerName ? `owner ${data.ownerName} (${data.ownerId})` : "",
      ...gift(data.stuffData),
    ].filter(Boolean).join("\n");
    fit(field);
    this.updateWindow?.();
    return result;
  });

  ext.wrap("InfoStandUserView", "updateInfo", function (next, info, ...args) {
    const result = next(info, ...args);
    const field = this._infostandElementList?.getListItemByName("realname_text");
    if (!field || !info) return result;
    const user = ext.game.room?.user(info.userRoomId);
    field.text = [line(`id ${info.webID}`, `index ${info.userRoomId}`), where(user)].filter(Boolean).join("\n");
    fit(field);
    this.updateWindow?.();
    return result;
  });
})();
