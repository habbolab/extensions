const ext = oc.extension();
const { xml, View, cut, KINDS, AMOUNTS, LIGHTS, TILE, tilesOf, kept, here, nameOf, onlyHere, setOnlyHere, skyOf, change, forget, colourNow, watchRoom } = ext.parts;
const { about, heading, menu, checkbox, table, action, CARD } = xml;

const [W, H] = [130, 106];
const state = ext.state({ room: "" });
const ref = (key) => ({ get: () => skyOf()[key], set: (value) => change({ [key]: value }) });
const captionOf = (choices, value) => choices.find(([each]) => each === value)?.[1] ?? "";

// A little room in this weather, for the card on top.
function preview(sky) {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const pen = canvas.getContext("2d");
  const shape = (colour, ...points) => {
    pen.fillStyle = colour;
    pen.beginPath();
    points.forEach((point) => pen.lineTo(...point));
    pen.fill();
  };
  pen.fillStyle = "#2f7396";
  pen.fillRect(0, 0, W, H);
  shape("#9496a6", [15, 59], [15, 37], [65, 12], [65, 34]);
  shape("#b8bccb", [65, 12], [115, 37], [115, 59], [65, 34]);
  shape("#9a6a10", [65, 34], [115, 59], [65, 84], [15, 59]);
  pen.globalCompositeOperation = "multiply";
  pen.fillStyle = `#${colourNow(sky).toString(16).padStart(6, "0")}`;
  pen.fillRect(0, 0, W, H);
  pen.globalCompositeOperation = "source-over";
  for (const { pixels } of sky.kind ? tilesOf(sky.kind, sky.amount) : []) {
    const tile = Object.assign(document.createElement("canvas"), { width: TILE, height: TILE });
    tile.getContext("2d").putImageData(new ImageData(pixels, TILE, TILE), 0, 0);
    pen.drawImage(tile, 0, 0);
  }
  return pen.getImageData(0, 0, W, H).data;
}

let drawn = null;
function showPreview(view, sky) {
  const element = view.find("sky_picture");
  const key = `${sky.kind} ${sky.amount} ${colourNow(sky)}`;
  element.visible = true;
  if (drawn?.key === key && drawn.element === element) return;
  const bitmap = oc.class("BitmapData").fromRgbaBytes(W, H, preview(sky));
  Object.assign(element, { bitmap });
  drawn?.bitmap.dispose();
  drawn = { key, element, bitmap };
}

const rooms = () => Object.entries(kept.rooms);
const page = {
  xml: (w, h) => {
    const third = Math.floor((w - 16) / 3);
    const top = CARD + 92;
    return about(0, 0, w, "sky") +
      [["Weather", "kind"], ["Amount", "amount"], ["Light", "light"]].map(([caption, name], at) =>
        heading(at * (third + 8) + 2, CARD + 8, caption) + menu(at * (third + 8), CARD + 28, third, name)).join("") +
      checkbox(0, CARD + 60, 200, "flashes", "Lightning flashes") +
      table(0, top, w, h - top - 34, "rooms") + action(w - 100, h - 28, 100, "remove", "Remove", "", 26);
  },
  setUp(view) {
    view.menu("kind", KINDS, ref("kind"));
    view.menu("amount", AMOUNTS, ref("amount"));
    view.menu("light", LIGHTS, ref("light"));
    view.box("flashes", { get: () => kept.flashes, set: (on) => (kept.flashes = on) });
    view.table("rooms", [["Room with its own", ([id]) => cut(nameOf(id), 260), 0.56], ["Weather", ([, room]) => captionOf(KINDS, room.sky.kind), 0.22], ["Light", ([, room]) => captionOf(LIGHTS, room.sky.light), 0.22]],
      ([id]) => id, ([id]) => (state.room = id));
    view.onClick("remove", () => state.room && forget(state.room));
  },
  draw(view) {
    const sky = skyOf();
    const on = Boolean(sky.kind || sky.light);
    view.card("sky", {
      title: here() ? nameOf(here()) : "All rooms",
      from: onlyHere() ? "Weather of this room" : "Weather of all rooms",
      status: on ? "Only on your screen" : "",
      counts: sky.kind ? `${captionOf(KINDS, sky.kind)}, ${captionOf(AMOUNTS, sky.amount).toLowerCase()}` : "Clear",
      line: sky.light ? `Light: ${captionOf(LIGHTS, sky.light).toLowerCase()}` : "Light as the room",
      buttons: [here() ? [onlyHere() ? "All rooms" : "Only here", () => setOnlyHere(!onlyHere())] : null, on ? ["Turn off", () => change({ kind: "", light: "" })] : null],
    });
    showPreview(view, sky);
    view.tables.rooms.show(rooms(), rooms().find(([id]) => id === state.room));
    view.show("remove", rooms().some(([id]) => id === state.room));
  },
};

const view = new View({
  id: "weather",
  title: "Weather",
  width: 600,
  height: 500,
  command: ":weather",
  pages: { weather: page },
  head: () => ["Weather", skyOf().kind ? captionOf(KINDS, skyOf().kind) : "Clear"],
  watch: [kept, state],
});
watchRoom(() => view.render());
