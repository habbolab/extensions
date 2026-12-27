const ext = oc.extension();

// What your own avatar looks like for you alone. `effect` -1 is the one you have.
const trying = ext.state({ figure: "", gender: "M", effect: -1 });
const isTrying = () => Boolean(trying.figure) || trying.effect >= 0;
let hidden = false;

const myObject = () => {
  const { engine, me } = ext.game;
  return me?.index == null ? null : engine.getRoomObject(engine.activeRoomId, me.index, 100);
};
const drawAgain = () => {
  const view = myObject()?.getVisualization();
  if (view) view._modelUpdateId = -1;
};
// First here, so last when the extension stops: the client draws the real look again.
ext.own(drawAgain);

const changed = (model) =>
  new Proxy(model, {
    get(target, key) {
      if (key === "getString")
        return (name) => {
          const real = target.getString(name);
          if (!trying.figure || !["figure", "gender"].includes(name)) return real;
          return name === "gender" ? trying.gender : trying.figure + (/\.bds-.*/.exec(real ?? "")?.[0] ?? "");
        };
      if (key === "getNumber") return (name) => (name === "figure_effect" && trying.effect >= 0 ? trying.effect : target.getNumber(name));
      const value = target[key];
      return typeof value == "function" ? value.bind(target) : value;
    },
  });
ext.wrap("AvatarVisualization", "updateModel", function (next, model, ...rest) {
  return next(isTrying() && !hidden && this.object === myObject() ? changed(model) : model, ...rest);
});
ext.own(trying.watch(drawAgain));

// A photo for the hotel shows what you really wear.
ext.wrap("RoomEngine", "getRenderRoomMessage", function (next, ...args) {
  const canvas = args[5] > -1 ? this.getRoomCanvas(this.activeRoomId, args[5]) : this.getActiveRoomActiveCanvas();
  if (!canvas || !isTrying()) return next(...args);
  const show = (off) => {
    hidden = off;
    drawAgain();
    canvas.render(-1, true);
  };
  try {
    show(true);
    return next(...args);
  } finally {
    show(false);
  }
});

const tryOn = (figure, gender) => Object.assign(trying, { figure, gender });
const stopTrying = () => Object.assign(trying, { figure: "" });
const effectName = (id) => {
  const name = ext.ui.windowManager?.localization?.getLocalization(`fx_${id}`, "");
  return name || `Effect ${id}`;
};
let effects = [];
function effectsKnown() {
  if (!effects.length) effects = [...(ext.ui.windowManager?.avatarRenderer?.effectMap?.keys() ?? [])].filter((id) => /^\d+$/.test(id)).map((id) => ({ id: Number(id), name: effectName(id) })).sort((a, b) => a.id - b.id);
  return effects;
}

ext.parts = { ...ext.parts, trying, isTrying, tryOn, stopTrying, effectName, effectsKnown };
