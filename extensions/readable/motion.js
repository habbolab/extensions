const ext = oc.extension();
const { options } = ext.parts;

// How long furni may move after its state changed, so a gate still shows that it opened.
const SETTLE = 1500;

ext.wrap("PooledChatBubble", "moveTo", function (next, x, y) {
  return options.still ? this.warpTo(x, y) : next(x, y);
});
// The view goes to you in one step instead of sliding.
ext.wrap("RoomCamera", "update", (next, delta, snap) => next(delta, options.still ? 1e9 : snap));

const seen = new WeakMap();
ext.wrap("AnimatedFurnitureVisualization", "updateAnimations", function (next, scale) {
  if (!options.still) return next(scale);
  const now = performance.now();
  const key = `${this._animationStateData.animationId} ${scale}`;
  let last = seen.get(this);
  if (!last || last.key !== key || this.resetAnimation) seen.set(this, (last = { key, at: now }));
  return now - last.at < SETTLE ? next(scale) : 0;
});

// Shaking, turning and the zoom when you come in.
for (const name of ["RoomShakingEffect", "RoomRotatingEffect", "RoomEnterEffect"]) {
  const effect = oc.class(name);
  if (!effect) continue;
  const shown = effect.isVisualizationOn;
  effect.isVisualizationOn = () => !options.still && shown.call(effect);
  ext.own(() => (effect.isVisualizationOn = shown));
}
