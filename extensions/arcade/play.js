const ext = oc.extension();
const { floorOf, largest, snake, sokoban, fit, parse, LEVELS, towers, TOWERS, scene, DRAWS, marks, clearScene, onVisit, roomId } = ext.parts;

const NAMES = { snake: "Snake", sokoban: "Sokoban", towers: "Tower defense" };
const KEYS = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left", KeyW: "up", KeyD: "right", KeyS: "down", KeyA: "left" };
const TICK = 50;
const KEPT = 8;

const kept = ext.state({ scores: {} }, { persist: true });
const hud = ext.state({ game: "", name: "", line: "", note: "", paused: false, on: false, done: false, more: false });
let run = null;

const listOf = (game, level) => (game === "sokoban" ? `sokoban ${level + 1}` : game);
// Fewer moves is better in sokoban, more points everywhere else.
const better = (list) => (list.startsWith("sokoban") ? (a, b) => a.score - b.score : (a, b) => b.score - a.score);
const scoresOf = (list) => kept.scores[list] ?? [];
function record(list, score) {
  if (!score) return;
  const best = [...scoresOf(list), { score, when: new Date().toISOString().slice(0, 10) }].sort(better(list)).slice(0, KEPT);
  kept.scores = { ...kept.scores, [list]: best };
}
const forgetScores = (list) => (kept.scores = { ...kept.scores, [list]: [] });

// The keys of a game are typed into a field of its own, so they reach neither the chat nor anything that walks you.
const field = document.createElement("input");
field.setAttribute("aria-label", "Arcade keys");
field.readOnly = true;
field.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
ext.own(() => field.remove());
const take = () => ext.setTimeout(() => {
  if (!run || run.done) return;
  field.focus({ preventScroll: true });
  hud.paused = document.activeElement !== field;
}, 60);
ext.listen(field, "blur", () => run && !run.done && (hud.paused = true));
ext.listen(field, "keydown", (event) => {
  if (!run || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  press(event.code);
});

const stopping = (ui) => ui.button("Stop", () => stop(), { kind: "red" });
const view = ext.ui.window({ id: "arcade_game", title: "Arcade", width: 300, x: 10, y: 60, watch: hud, onClose: () => stop() }, (ui) => [
  ui.title(() => hud.name),
  ui.text(() => hud.line),
  ui.text(() => hud.note, { color: "#3f9b4c", bold: true }),
  // A row keeps the place of a hidden button, so each moment has its own.
  ui.pages(() => (hud.done ? (hud.more ? "solved" : "done") : hud.paused ? "paused" : hud.game === "sokoban" ? "sokoban" : "playing"), {
    playing: [stopping(ui)],
    sokoban: [ui.row(ui.button("Undo", () => (press("KeyZ"), take())), ui.button("Restart", () => again()), stopping(ui))],
    paused: [ui.row(ui.button("Go on", () => take(), { kind: "green" }), stopping(ui))],
    done: [ui.row(ui.button("Again", () => again(), { kind: "green" }), stopping(ui))],
    solved: [ui.row(ui.button("Next level", () => next(), { kind: "green" }), ui.button("Again", () => again()), stopping(ui))],
  }),
]);

function status() {
  if (!run) return;
  const { game, state, level } = run;
  const best = scoresOf(listOf(game, level))[0]?.score;
  const line = {
    snake: () => `Score ${state.score}`,
    sokoban: () => `Level ${level + 1}, moves ${state.moves}`,
    towers: () => `Wave ${state.wave}, lives ${state.lives}, parts ${state.parts}, score ${state.score}`,
  }[game]();
  hud.line = best === undefined ? line : `${line}, best ${best}`;
  const idle = { snake: run.going ? "" : "Press an arrow", sokoban: "", towers: run.said || `Building: ${run.kind} (${TOWERS[run.kind].cost})` }[game];
  hud.note = run.done ? (run.solved ? "Solved" : "Game over") : hud.paused ? "Paused" : idle;
}

function draw() {
  DRAWS[run.game](run.view, run.state, run.laid);
  if (run.game === "towers") marks({ view: run.view, game: run.state, kind: run.kind });
}

function finish() {
  run.done = true;
  run.solved = run.game === "sokoban" && run.state.over;
  record(listOf(run.game, run.level), run.game === "sokoban" ? run.state.moves : run.state.score);
  field.blur();
  Object.assign(hud, { done: true, more: run.solved && run.level + 1 < LEVELS.length });
}

function press(code) {
  if (!run) return;
  if (code === "Escape") return run.done ? stop() : field.blur();
  if (run.done) return void (code === "Enter" && again());
  if (hud.paused) return;
  const { game, state } = run;
  const way = KEYS[code];
  if (game === "snake" && way) {
    state.turn(way);
    run.going = true;
  }
  if (game === "sokoban") {
    if (way) state.move(way);
    if (code === "KeyZ") state.undo();
    if (code === "KeyR") return again();
  }
  if (game === "towers") {
    run.said = "";
    if (way) state.move(way);
    if (code === "Digit1") run.kind = "robot";
    if (code === "Digit2") run.kind = "cannon";
    if (code === "Space" || code === "Enter") run.said = state.build(state.cursor, run.kind);
    if (code === "KeyX") state.sell(state.cursor);
    if (code === "KeyN") state.call();
  }
  if (game !== "snake") draw();
  if (game === "sokoban" && state.over) finish();
  status();
}

function step() {
  if (!run || run.done || hud.paused) return void status();
  if (roomId() !== run.room) return stop();
  const now = performance.now();
  const passed = Math.min(now - run.last, 200);
  run.last = now;
  if (run.game === "snake" && run.going) {
    run.wait += passed;
    if (run.wait >= run.state.pace()) {
      run.wait = 0;
      run.state.tick();
      draw();
    }
  }
  if (run.game === "towers") {
    run.state.tick(passed / 1000);
    draw();
  }
  // The furni of the walls can come late, and only then take how see-through they are.
  if (run.game === "sokoban") draw();
  if (run.state.over) finish();
  status();
}

// Why a game can not start here, or what it starts with.
function prepare(game, level) {
  const room = ext.game.room;
  if (!room) return { refused: "Go into a room first" };
  if (ext.game.engine.getActiveRoomIsPlayingGame()) return { refused: "A game is going on" };
  const floor = floorOf(room);
  if (game === "sokoban") {
    const laid = fit(parse(LEVELS[level]), floor.tiles);
    return laid ? { floor, laid, state: sokoban(laid) } : { refused: "Not enough free floor here" };
  }
  const state = (game === "snake" ? snake : towers)(largest(floor));
  return state ? { floor, state } : { refused: "Not enough free floor here" };
}

function start(game, level = 0) {
  const made = prepare(game, level);
  if (made.refused) return made.refused;
  clearScene();
  run?.ticking();
  run = { game, level, room: roomId(), state: made.state, laid: made.laid, view: scene(roomId(), made.floor), last: performance.now(), wait: 0, kind: "robot", said: "", going: false, done: false, solved: false };
  Object.assign(hud, { game, name: NAMES[game], on: true, done: false, paused: false, more: false });
  run.ticking = ext.setInterval(step, TICK);
  if (!field.isConnected) document.body.append(field);
  draw();
  status();
  view.open();
  take();
  return "";
}
const again = () => run && start(run.game, run.level);
const next = () => run && start(run.game, run.level + 1);

function stop() {
  if (!run) return;
  // An endless game that is left still counts.
  if (!run.done && run.game !== "sokoban") record(listOf(run.game, run.level), run.state.score);
  run.ticking();
  run = null;
  clearScene();
  field.blur();
  field.remove();
  Object.assign(hud, { on: false, paused: false, done: false });
  view.close();
}
onVisit((named) => !named && stop());
ext.own(() => run?.ticking());

ext.parts = { ...ext.parts, NAMES, kept, hud, listOf, scoresOf, record, forgetScores, start, stop, press, current: () => run };
