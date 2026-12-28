const ext = oc.extension();
const { options } = ext.parts;

// How each kind of colour blindness sees red, green and blue.
const SEEN = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
// What gets lost of a colour is added to the colours that can be told apart.
const SHIFT = {
  protan: [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]],
  deutan: [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]],
  tritan: [[1, 0, 0.7], [0, 1, 0.7], [0, 0, 0]],
};
function matrixOf(kind) {
  const seen = SEEN[kind];
  return SHIFT[kind].flatMap((row, at) => [
    ...[0, 1, 2].map((to) => (at === to ? 1 : 0) + row.reduce((sum, share, k) => sum + share * ((k === to ? 1 : 0) - seen[k][to]), 0)),
    0,
    0,
  ]).concat([0, 0, 0, 1, 0]);
}

// The whole picture of the game, windows and all. Photos are made from the room itself, so they keep their colours.
const stage = () => {
  let at = ext.ui.desktop()?.getDisplayObject()?.pixiObject;
  while (at?.parent) at = at.parent;
  return at ?? null;
};
let worn = null;
const area = () => new (oc.class("Rectangle"))(0, 0, innerWidth, innerHeight);
function take() {
  if (!worn) return;
  const { root, filter } = worn;
  const rest = (root.filters ?? []).filter((each) => each !== filter);
  root.filters = rest.length ? rest : null;
  if (!rest.length) root.filterArea = null;
  filter.destroy();
  worn = null;
}
function see() {
  const kind = SEEN[options.colours] ? options.colours : "";
  if (worn?.kind === kind) return;
  take();
  const root = kind && stage();
  if (!root) return;
  const filter = new (oc.class("ColorMatrixFilter"))();
  filter.matrix = matrixOf(kind);
  filter.resolution = devicePixelRatio;
  root.filterArea = area();
  root.filters = [...(root.filters ?? []), filter];
  worn = { kind, root, filter };
}
ext.listen(window, "resize", () => worn && (worn.root.filterArea = area()));
options.watch(see);
// The game may not be drawn yet when the extension starts.
ext.setInterval(see, 1000);
ext.own(take);
see();

ext.parts = { ...ext.parts, matrixOf };
