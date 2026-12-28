const ext = oc.extension();

// A furni as the client draws it, as a picture for a card of 130 by 106.
function portrait(typeId, keep) {
  const show = (bitmap) => {
    const source = bitmap.getSyncedSurfaceCanvas();
    const card = Object.assign(document.createElement("canvas"), { width: 130, height: 106 });
    const pen = card.getContext("2d");
    pen.imageSmoothingEnabled = false;
    const times = Math.min(2, Math.min(126 / source.width, 102 / source.height));
    const scale = times < 1 ? times : Math.floor(times);
    pen.drawImage(source, Math.round((130 - source.width * scale) / 2), Math.round((106 - source.height * scale) / 2), source.width * scale, source.height * scale);
    keep(card.toDataURL());
  };
  const found = ext.game.engine.getFurnitureImage(typeId, new (oc.class("Vector3d"))(90), 64, { imageReady: ext.guard((_, bitmap) => show(bitmap), "drawing a furni"), imageFailed: () => {} });
  if (found.id === 0 && found.data) show(found.data);
}

ext.parts = { ...ext.parts, portrait };
