const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, SAVES, download, fileSize, GLIDES, HOLDS, ZOOMS, kept, shotsOf, setShots, newShot, nearestZoom, changeShot, removeShot, earlier, seconds, saveScene, loadScene, removeScene, show, play } = ext.parts;
const { about, menu, table, action, field, CARD } = xml;

const picked = ext.state({ shot: -1, scene: "", aiming: null, problem: "" });
const shots = () => shotsOf(roomId());
const shot = () => shots()[picked.shot];
const users = () => ext.game.room?.users ?? [];
const change = (changes) => shot() && changeShot(roomId(), picked.shot, changes);
onVisit((named) => !named && Object.assign(picked, { shot: -1, aiming: null, problem: "" }));

// The tile in the middle of the screen, and how far you are zoomed in.
function seen() {
  const canvas = ext.game.engine.getActiveRoomActiveCanvas();
  const Vector = oc.class("Vector3d");
  const point = {
    x: (canvas._canvasWidth / 2 - canvas.screenOffsetX) / canvas.scale - canvas._canvasWidth / 2,
    y: (canvas._canvasHeight / 2 - canvas.screenOffsetY) / canvas.scale - canvas._canvasHeight / 2,
  };
  const tile = canvas.geometry.getPlanePosition(point, new Vector(0, 0, 0), new Vector(1, 0, 0), new Vector(0, 1, 0));
  return { at: { x: tile.x, y: tile.y }, zoom: (canvas.scale * canvas.geometry.scale * 100) / 64 };
}

function add() {
  const { at, zoom } = seen();
  setShots(roomId(), [...shots(), newShot(at, zoom)]);
  picked.shot = shots().length - 1;
}
function takeView() {
  const { at, zoom } = seen();
  change({ at, follow: "", zoom: nearestZoom(zoom) });
}

// While a tile is being picked, a click on the floor is for the light and you do not walk there.
ext.packets.intercept("out", "MoveAvatar", (message) => {
  if (picked.aiming === null) return;
  if (!view.isOpen) return void (picked.aiming = null);
  message.block();
  const [x, y] = message.args;
  const floor = ext.game.engine.getObjectRoom(ext.game.room.id)?.getEventHandler()?._planeParser;
  if (picked.aiming === picked.shot) change({ light: { tile: [x, y, floor?.getTileHeight(x, y) ?? 0] } });
  picked.aiming = null;
});

const roll = (record) => {
  picked.aiming = null;
  view.close();
  try {
    play(shots(), { record, done: () => view.open() });
    picked.problem = "";
  } catch (error) {
    picked.problem = error.message;
    view.open();
  }
};

const named = (value) => (value.startsWith("@") ? value.slice(1) : "");
const lightOf = (light) => (!light ? "" : light.user ? light.user : `Tile ${light.tile[0]}, ${light.tile[1]}`);
// The names in the room, and the one a shot has even when that person left.
const people = (name) => [...new Set([...users().map((user) => user.name), ...(name ? [name] : [])])];
const cameras = () => [["", "This spot"], ...people(shot()?.follow).map((name) => [`@${name}`, `Follow ${name}`])];
const lights = () => [
  ["", "No spotlight"],
  ...(shot()?.light?.tile ? [["tile", `Light on ${lightOf(shot().light).toLowerCase()}`]] : []),
  ["pick", "Light on a tile"],
  ...people(shot()?.light?.user).map((name) => [`@${name}`, `Light on ${name}`]),
];
function setLight(value) {
  if (value === "pick") picked.aiming = picked.shot;
  else {
    picked.aiming = null;
    if (value !== "tile") change({ light: value ? { user: named(value) } : null });
  }
}

const long = (time) => `${Math.round(time)} second${Math.round(time) === 1 ? "" : "s"}`;
function card() {
  const count = shots().length;
  const made = show.made;
  return {
    title: !roomId() ? "No room" : count ? `${count} shot${count === 1 ? "" : "s"}, ${long(seconds(shots()))}` : "No shots yet",
    from: made ? `Video of ${long(made.seconds)}, ${made.type.toUpperCase()}, ${fileSize(made.blob)}` : "",
    status: picked.problem || (picked.aiming !== null ? "Click a tile in the room" : made && !SAVES ? "Saving needs the browser" : ""),
    tone: picked.problem ? INK.red : INK.green,
    buttons: count ? [["Play", () => roll(false)], ["Record", () => roll(true)], made && SAVES ? ["Save video", () => download(made.blob, made.name)] : null] : [],
  };
}

const EDIT = CARD + 8;
const MORE = EDIT + 32;
const BUTTONS = MORE + 32;
const LIST = BUTTONS + 32;
const COLUMNS = [
  ["Shot", (item) => item.number, 0.08],
  ["Camera", (item) => (item.follow ? `Follow ${item.follow}` : "This spot"), 0.2],
  ["Zoom", (item) => `${item.zoom}%`, 0.09],
  ["Time", (item) => `${item.glide + item.hold} s`, 0.08],
  ["Spotlight", (item) => lightOf(item.light), 0.17],
  ["Subtitle", (item) => item.text, 0.38],
];
const EDITORS = ["camera", "zoom", "glide", "hold", "light"];

const pages = {
  shots: {
    xml(w, h) {
      const wide = (w - 8 * 3) / 4;
      return (
        about(0, 0, w, "show", "none") +
        ["camera", "zoom", "glide", "hold"].map((name, at) => menu(at * (wide + 8), EDIT, wide, name)).join("") +
        menu(0, MORE, wide, "light") +
        field(wide + 8, MORE, w - wide - 8, "text", "Subtitle") +
        action(0, BUTTONS, 100, "add", "Add shot", "green") + action(108, BUTTONS, 100, "take", "Use view") +
        action(w - 208, BUTTONS, 100, "up", "Move up") + action(w - 100, BUTTONS, 100, "remove", "Remove") +
        table(0, LIST, w, h - LIST - 34, "list") +
        field(0, h - 26, w - 376, "name", "Scene name") + action(w - 368, h - 27, 100, "keep", "Save scene") +
        menu(w - 260, h - 26, 152, "scene") + action(w - 100, h - 27, 100, "drop", "Delete")
      );
    },
    setUp(view) {
      const of = (key) => ({ get: () => (shot() ?? newShot(null, 100))[key], set: (value) => change({ [key]: value }) });
      view.menu("camera", cameras, { get: () => (shot()?.follow ? `@${shot().follow}` : ""), set: (value) => change({ follow: named(value) }) });
      view.menu("zoom", ZOOMS.map((zoom) => [zoom, `Zoom ${zoom}%`]), of("zoom"));
      view.menu("glide", GLIDES.map((time) => [time, time ? `Move ${time} s` : "Cut"]), of("glide"));
      view.menu("hold", HOLDS.map((time) => [time, `Stay ${time} s`]), of("hold"));
      view.menu("light", lights, { get: () => (picked.aiming !== null ? "pick" : shot()?.light?.tile ? "tile" : shot()?.light ? `@${shot().light.user}` : ""), set: setLight });
      view.menu("scene", () => [["", "Load scene"], ...kept.scenes.map((scene) => [scene.name, scene.name])], {
        get: () => picked.scene,
        set(name) {
          const scene = kept.scenes.find((other) => other.name === name);
          if (scene && roomId()) {
            loadScene(scene, roomId());
            view.setText("name", scene.name);
            view.show("name_hint", false);
            picked.problem = scene.room === roomId() ? "" : "This scene was made in another room";
          }
          Object.assign(picked, { scene: name, shot: scene ? 0 : -1, aiming: null });
        },
      });
      view.table("list", COLUMNS, (item) => item.number, (item) => Object.assign(picked, { shot: item.number - 1, aiming: null }));
      view.typed("text", (text) => !view.filling && change({ text: text.slice(0, 90) }));
      view.typed("name");
      view.onClick("add", () => roomId() && add());
      view.onClick("take", takeView);
      view.onClick("up", () => (picked.shot = earlier(roomId(), picked.shot)));
      view.onClick("remove", () => {
        removeShot(roomId(), picked.shot);
        picked.shot = Math.min(picked.shot, shots().length - 1);
      });
      view.onClick("keep", () => shots().length && (picked.scene = saveScene(view.valueOf("name"), roomId()).name));
      view.onClick("drop", () => {
        removeScene(picked.scene);
        picked.scene = "";
      });
    },
    draw(view) {
      const one = shot();
      for (const name of EDITORS) view.find(name)[one ? "enable" : "disable"]();
      view.find("text")[one ? "enable" : "disable"]();
      for (const name of ["take", "up", "remove"]) view.show(name, Boolean(one));
      view.show("add", Boolean(roomId()));
      view.show("keep", shots().length > 0);
      view.show("drop", kept.scenes.some((scene) => scene.name === picked.scene));
      view.card("show", card());
      if (one && view.valueOf("text") !== one.text) {
        view.filling = true;
        view.setText("text", one.text);
        view.filling = false;
      }
      view.show("text_hint", !one?.text);
      view.tables.list.show(shots().map((item, at) => ({ ...item, number: at + 1 })), one ? { number: picked.shot + 1 } : null);
    },
  },
};

const view = new View({
  id: "director",
  title: "Director",
  pages,
  head: () => ["Director", roomId() ? roomName() : "No room"],
  watch: [ext.game, kept, picked, show, { watch: onVisit }],
  menu: "Director",
  onOpen: () => picked.shot < 0 && shots().length && (picked.shot = 0),
});
// The command also stops a show that is playing.
ext.ui.command(":director", () => (show.running ? show.running.stop() : view.toggle()));
ext.parts.view = view;
