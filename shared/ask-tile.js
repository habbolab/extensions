const ext = oc.extension();
const { work, room, roomName, whole, sizeOf, Stopped } = ext.parts;

// Asks for a tile: the next click on the floor or on a furni tells which, and does nothing else.
const asking = ext.state({ text: "", busy: false });
const AFTER = 400;
let answer = null;
let answered = 0;
const click = (tile, item) => {
  const done = answer;
  answer = null;
  answered = Date.now();
  asking.text = "";
  done?.(tile, item);
};
ext.packets.intercept("out", "MoveAvatar", (message) => {
  // One click on a furni can send both.
  if (!answer) return void (Date.now() - answered < AFTER && message.block());
  message.block();
  const [x, y] = message.args.map(Number);
  click([x, y]);
});
ext.packets.intercept("out", ["ClickFurni", "UseFurniture"], (message) => {
  if (!answer) return;
  const item = room.floor.get(Number(message.args[0]));
  if (!item) return;
  message.block();
  click([item.x, item.y], item);
});
const askFor = (text, take) =>
  new Promise((done, failed) => {
    answer?.(null);
    asking.text = text;
    answer = (tile, item) => (tile ? take(tile, item, done, failed) : failed(new Stopped("Stopped")));
  });
const askTile = (text) => askFor(text, (tile, item, done) => done(tile));
const askItem = (text) => askFor(text, (tile, item, done, failed) => (item ? done(item) : failed(new Error("That is not a furni"))));
const askArea = async () => {
  const [a, b] = await askTile("Click the first corner");
  const [c, d] = await askTile("Click the corner across");
  return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(a - c) + 1, h: Math.abs(b - d) + 1 };
};
const single = ([x, y]) => ({ x, y, w: 1, h: 1 });

const count = (number) => (number ?? 0).toLocaleString("en");
async function agree(text, yes) {
  if (!(await ext.ui.confirm(text, { yes }))) throw new Stopped("Stopped");
}
// The room it was asked in, which has to be the room it happens in.
async function here() {
  if (work.busy) throw new Error(`${work.title} is still running`);
  await whole();
  const { id } = room;
  return () => {
    if (room.id !== id || room.leaving) throw new Error("You went to another room");
  };
}

const touches = ({ x, y, w, h }) => (item) => {
  const [across, down] = sizeOf(item.name, item.dir);
  return item.x < x + w && item.x + across > x && item.y < y + h && item.y + down > y;
};
const inArea = (area) => [...room.floor.values()].filter(touches(area));

Object.assign(ext.parts, { asking, askTile, askItem, askArea, cancelTile: () => click(null), single, count, agree, here, touches, inArea, inRoom: () => `in ${roomName()}` });
