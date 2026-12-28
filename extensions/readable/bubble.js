const ext = oc.extension();

// Chat bubbles over the room, restyled on your own screen only. Two extensions can do it at once: each leaves what it
// wants on the bubble, and the higher rank wins.
//   scale  how much larger the letters are
//   words  (item, args, draw, style): may change the line, its name and the style while it is laid out
//   skin   (item, name) => { fill, edge, ink } or null
function chatBubbles({ rank, scale = () => 1, words = (item, args, draw) => draw(args), skin = () => null }) {
  let chat = null;
  let live = true;

  const resize = (factor) => {
    if (!chat) return;
    const scales = (chat.ocScales ??= new Map());
    if (factor > 1) scales.set(ext.id, factor);
    else scales.delete(ext.id);
    if (!scales.size) return delete chat.chatFontSizeScale;
    let home = Object.getPrototypeOf(chat);
    while (home && !Object.getOwnPropertyDescriptor(home, "chatFontSizeScale")) home = Object.getPrototypeOf(home);
    if (!home) return;
    const usual = Object.getOwnPropertyDescriptor(home, "chatFontSizeScale").get;
    Object.defineProperty(chat, "chatFontSizeScale", {
      configurable: true,
      get() {
        return usual.call(this) * (this.ocPlain ? 1 : Math.max(...this.ocScales.values()));
      },
    });
  };

  const strip = (bubble) => {
    const worn = bubble.ocWorn;
    if (!worn) return;
    worn.sprite.parent?.removeChild(worn.sprite);
    if (bubble._background) bubble._background.visible = true;
    bubble._emblemBitmap.visible = true;
    if (bubble._pointer.bitmapData === worn.tip) bubble._pointer.bitmapData = worn.pointer;
    worn.tip?.dispose();
    bubble.ocWorn = null;
  };
  // A small tail in the colours of the bubble, where the pointer of the style was.
  const tail = (width, height, fill, edge) => {
    const bitmap = new (oc.class("BitmapData"))(width, height, true, 0);
    for (let y = 0; y < height; y++) {
      const from = y;
      const wide = width - 2 * y;
      if (wide <= 0) break;
      bitmap.fillRect({ x: from, y, width: wide, height: 1 }, (0xff000000 | edge) >>> 0);
      if (wide > 4) bitmap.fillRect({ x: from + 2, y, width: wide - 4, height: 1 }, (0xff000000 | fill) >>> 0);
    }
    return bitmap;
  };
  const wear = (bubble) => {
    strip(bubble);
    const want = Object.assign({}, ...Object.keys(bubble.ocWants).sort().map((key) => bubble.ocWants[key]));
    const { fill, edge = 0, ink } = want;
    const { _background: back, _pointer: pointer } = bubble;
    if (fill === undefined || !back) return;
    const [width, height] = [Math.round(back.width), Math.round(back.height)];
    const sprite = new bubble._clipMask.constructor();
    const pen = sprite.graphics;
    const box = (colour, x, y, w, h) => {
      pen.beginFill(colour);
      pen.drawRect(x, y, w, h);
      pen.endFill();
    };
    box(edge, 2, 0, width - 4, height);
    box(edge, 0, 2, width, height - 4);
    box(fill, 2, 2, width - 4, height - 4);
    bubble.addChildAt(sprite, bubble.getChildIndex(back) + 1);
    back.visible = false;
    bubble._emblemBitmap.visible = false;
    const worn = (bubble.ocWorn = { sprite, pointer: pointer.bitmapData, tip: null });
    if (worn.pointer && pointer.parent === bubble) {
      pointer.bitmapData = worn.tip = tail(11, 6, fill, edge);
      pointer.y = height - 2;
      bubble.setChildIndex(pointer, bubble.numChildren - 1);
    }
    if (ink !== undefined) Object.assign(bubble._textField, { textColor: ink, alpha: 1 });
  };

  ext.wrap("ChatFlowStage", "update", function (next, ...args) {
    if (this._component && this._component !== chat) {
      chat = this._component;
      resize(scale());
    }
    return next(...args);
  });
  // The chat history stays as the client draws it.
  ext.wrap("ChatBubbleFactory", "getHistoryLineEntry", function (next, ...args) {
    const component = this._component;
    component.ocPlain = true;
    try {
      return next(...args);
    } finally {
      component.ocPlain = false;
    }
  });
  ext.wrap("PooledChatBubble", "recreate", function (next, ...args) {
    const item = this._chatItem;
    const style = this._style;
    // Wired, notifications and the hotel's own lines keep their look.
    if (!live || !item || !style || style.isAnonymous || style.isSystemStyle || style.isNotification || style.allowHTML) return next(...args);
    const outer = !this.ocBusy;
    if (outer) Object.assign(this, { ocBusy: true, ocArgs: args, ocWants: {} });
    try {
      words(item, args, (changed) => next(...changed), style);
      const want = skin(item, args[0]);
      if (want) this.ocWants[rank] = want;
      this.cacheAsBitmap = false;
      wear(this);
      this.cacheAsBitmap = true;
    } finally {
      if (outer) this.ocBusy = false;
    }
  });
  ext.wrap("PooledChatBubble", "unregister", function (next) {
    strip(this);
    return next();
  });
  // The client moves the pointer of a bubble up and down with its own picture in mind.
  ext.wrap("PooledChatBubble", "repositionPointer", function (next, ...args) {
    next(...args);
    if (this.ocWorn?.tip && this._background) this._pointer.y = Math.round(this._background.height) - 2;
  });

  // Draws the bubbles that are up once more, as they should look now.
  function redraw() {
    resize(live ? scale() : 1);
    const stage = chat?._chatFlowStage;
    if (!stage || stage.disposed) return;
    stage._bubbles.forEach((old, at) => {
      const bubble = old._visualization;
      if (!bubble?.ocArgs || !bubble._chatItem || bubble.readyToRecycle) return;
      const { _chatItem: item, _faceBitmapData: face, _style: style, ocArgs: args } = bubble;
      const before = old.visualRect.clone();
      strip(bubble);
      bubble.unregister();
      Object.assign(bubble, { chatItem: item, style, face });
      bubble.recreate(...args);
      bubble.visible = true;
      const wide = stage._lineByLineMode || bubble.width >= stage.MINIMUM_COLLIDER_WIDTH;
      const entity = new (oc.class(wide ? "ChatBubbleSimulationEntity" : "ChatBubbleSimulationWithLimitedWideRect"))(bubble, stage._lineByLineMode);
      const { width, height } = entity.visualRect;
      const { x = 0, y = 0 } = bubble.overlap ?? {};
      entity.initializePosition(before.x + Math.round((before.width - width) / 2) - x, before.y + before.height - height - y);
      stage._bubbles[at] = entity;
      entity.syncToVisualization(true);
    });
  }
  ext.own(() => {
    live = false;
    redraw();
  });

  return { redraw: ext.guard(redraw, "drawing the chat again") };
}

ext.parts = { ...ext.parts, chatBubbles };
