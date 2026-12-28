const ext = oc.extension();
const { roomName, onVisit, csv, dateOf, timeOf } = ext.parts;

const MOST = 100;
const KEPT = 2000;
const LINE = 100;
const LINES = ["Welcome! Say {word} to join the game", "{name}, it is your turn", "Time is up, {name}", "{name} has {score} points", "{name} wins, well played!"];

const data = ext.state(
  { players: [], turn: 0, after: 0, winners: [], prizes: [], lines: LINES.map((text, at) => ({ id: at + 1, text })), seconds: 60, word: "play" },
  { persist: "data" },
);
const live = ext.state({ open: false, ends: 0, over: false });

const playerOf = (id) => data.players.find((player) => player.id === id);
const up = () => playerOf(data.turn);
const winsOf = (id) => data.winners.filter((winner) => winner.id === id).length;
const keyAfter = (list) => (list.length ? Math.max(...list.map(({ key }) => key)) + 1 : 1);

const stopClock = () => Object.assign(live, { ends: 0, over: false });
function add({ id, name, figure }) {
  if (playerOf(id) || data.players.length >= MOST) return false;
  data.players = [...data.players, { id, name, figure, score: 0 }];
  return true;
}
function remove(id) {
  const at = data.players.findIndex((player) => player.id === id);
  if (at < 0) return;
  // The turn goes on with who stood behind the one that leaves.
  const before = data.players[at - 1]?.id ?? 0;
  if (data.turn === id) {
    Object.assign(data, { turn: 0, after: before });
    stopClock();
  } else if (data.after === id) data.after = before;
  data.players = data.players.filter((player) => player.id !== id);
}
const clear = () => {
  Object.assign(data, { players: [], turn: 0, after: 0 });
  stopClock();
};
function give(id, now = Date.now()) {
  if (!playerOf(id)) return;
  Object.assign(data, { turn: id, after: 0 });
  Object.assign(live, { ends: data.seconds ? now + data.seconds * 1000 : 0, over: false });
}
function next(now) {
  const at = data.players.findIndex((player) => player.id === (data.turn || data.after));
  const player = data.players[(at + 1) % data.players.length];
  if (player) give(player.id, now);
}
function tick(now = Date.now()) {
  if (!live.ends || now < live.ends) return;
  Object.assign(live, { ends: 0, over: true });
  ext.ui.toast(`Time is up for ${up()?.name ?? "this turn"}`);
}
const point = (id, by) => (data.players = data.players.map((player) => (player.id === id ? { ...player, score: player.score + by } : player)));

function win(id, at = Date.now()) {
  const player = playerOf(id);
  if (!player) return;
  data.winners = [{ key: keyAfter(data.winners), at, id, name: player.name, score: player.score, room: roomName() }, ...data.winners].slice(0, KEPT);
  stopClock();
}
function givePrize(name, prize, at = Date.now()) {
  const [who, what] = [name.trim(), prize.trim()];
  if (!who || !what) return false;
  data.prizes = [{ key: keyAfter(data.prizes), at, name: who, prize: what, room: roomName() }, ...data.prizes].slice(0, KEPT);
  return true;
}
const forget = (list, key) => (data[list] = data[list].filter((entry) => entry.key !== key));

// One line for one click. Null when the line needs a name and there is none.
const fill = (text, player = up()) =>
  !player && /\{(name|score)\}/.test(text)
    ? null
    : text.replaceAll("{name}", () => player?.name ?? "").replaceAll("{score}", () => player?.score ?? "").replaceAll("{word}", () => data.word).slice(0, LINE);
function say(text, player) {
  const line = fill(text, player);
  if (!ext.game.room) ext.ui.toast("You are not in a room");
  else if (line === null) ext.ui.toast("Nobody is up");
  // A line like this is a command, and a name may start one. Only your own line may.
  else if (line.trim().startsWith(":") && !text.trim().startsWith(":")) ext.ui.toast("This line can not be said");
  else if (line.trim()) ext.game.say(line);
}
function addLine(text) {
  const line = text.trim().slice(0, LINE);
  if (!line || data.lines.length >= MOST) return false;
  data.lines = [...data.lines, { id: Math.max(0, ...data.lines.map(({ id }) => id)) + 1, text: line }];
  return true;
}
const removeLine = (id) => (data.lines = data.lines.filter((line) => line.id !== id));

function heard({ user, text }) {
  const word = data.word.trim().toLowerCase();
  if (!live.open || !word || user?.kind !== "user" || user.id === ext.game.me?.id) return;
  if (text.trim().toLowerCase() === word && add(user)) ext.ui.toast(`${user.name} joined the queue`);
}
ext.game.on("message", heard);
onVisit((named) => {
  if (named) return;
  live.open = false;
  stopClock();
});

const when = (at) => [dateOf(at), timeOf(at)];
const winnersCsv = () => csv(["date", "time", "name", "score", "wins", "room"], data.winners.map((entry) => [...when(entry.at), entry.name, entry.score, winsOf(entry.id), entry.room]));
const prizesCsv = () => csv(["date", "time", "name", "prize", "room"], data.prizes.map((entry) => [...when(entry.at), entry.name, entry.prize, entry.room]));

ext.parts = { ...ext.parts, data, live, playerOf, up, winsOf, add, remove, clear, give, next, tick, point, win, givePrize, forget, fill, say, addLine, removeLine, heard, winnersCsv, prizesCsv };
