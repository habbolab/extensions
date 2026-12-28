const ext = oc.extension();
const { allowed, inventory, roomId, onVisit } = ext.parts;

// The hotel is never asked faster than a player would, whatever a show says or how often it is started.
const GAP = 1000;
const SAY_GAP = 6000;
const LONGEST = 10 * 60_000;
// Where to look for each direction.
const LOOK = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

const shows = ext.list("shows", { persist: true, max: 50 });
const playing = ext.state({ id: "", at: 0, note: "" });
let run = null;
let speaking = false;
let lastSent = -Infinity;
let lastSaid = -Infinity;

const clock = () => Date.now();
const sleep = (ms) => new Promise((done) => ext.setTimeout(done, ms));

function send(step, going) {
  const { type, value } = step;
  const { packets, game } = ext;
  if (type === "dance") {
    packets.send("Dance", value);
    going.dancing = value > 0;
  } else if (type === "act") packets.send("AvatarExpression", value);
  else if (type === "posture") packets.send("ChangePosture", value);
  else if (type === "sign") packets.send("Sign", value);
  else if (type === "turn") {
    const { x, y } = game.me;
    packets.send("LookTo", x + LOOK[value][0], y + LOOK[value][1]);
  } else if (type === "effect") {
    if (!value) inventory()?.deselectAllEffects();
    // It can have run out since the step was made.
    else if (inventory()?.getActivatedAvatarEffects().some((effect) => effect.type === value)) inventory().setEffectSelected(value);
    else return false;
    going.effect = value > 0;
  } else if (type === "say") {
    speaking = true;
    try {
      game.say(value);
    } finally {
      speaking = false;
    }
    lastSaid = clock();
  } else return true;
  lastSent = clock();
  return true;
}

// Ends the show. In the room it played in, the dancing and the effect it began end with it.
function stop(note = "Stopped") {
  const going = run;
  if (!going) return;
  run = null;
  if (roomId() === going.room) {
    if (going.dancing) ext.packets.send("Dance", 0);
    if (going.effect) inventory()?.deselectAllEffects();
    if (going.dancing || going.effect) lastSent = clock();
  }
  Object.assign(playing, { id: "", at: 0, note });
}

async function play(show) {
  if (run) stop();
  if (!show?.steps.length || !roomId() || !ext.game.me) return;
  const going = (run = { room: roomId(), began: clock(), dancing: false, effect: false });
  const here = () => run === going && roomId() === going.room;
  Object.assign(playing, { id: show.id, at: 0, note: "" });
  let skipped = 0;
  do {
    for (const [at, step] of show.steps.entries()) {
      const free = Math.max(lastSent + GAP, step.type === "say" ? lastSaid + SAY_GAP : 0);
      if (free > clock()) await sleep(free - clock());
      if (!here()) return;
      playing.at = at + 1;
      if (!allowed(step) || !ext.guard(() => send(step, going), "playing a step")()) skipped++;
      await sleep(Math.max(1, step.wait) * 1000);
      if (!here()) return;
      if (clock() - going.began >= LONGEST) return stop("Ten minutes are over");
    }
  } while (show.repeat);
  // What the last steps began stays, as when you do it by hand.
  run = null;
  Object.assign(playing, { id: "", at: 0, note: skipped ? `Done, ${skipped} left out` : "Done" });
}
const toggle = (show) => (run && playing.id === show?.id ? stop() : ext.guard(play, "playing a show")(show));

const QUIET = ["Shift", "Control", "Alt", "Meta", "CapsLock"];
ext.listen(window, "keydown", (event) => {
  if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    const show = shows.find((each) => each.key === event.key);
    if (show) {
      event.preventDefault?.();
      if (!event.repeat) toggle(show);
      return;
    }
  }
  if (run && !QUIET.includes(event.key)) stop("You typed");
}, true);
// Typing on a screen keyboard, or anything said by hand or by another extension.
ext.packets.intercept("out", ["StartTyping", "Chat", "Shout", "Whisper"], () => {
  if (!speaking) stop("You typed");
});
ext.packets.intercept("in", ["FloodControl", "RemainingMutePeriod"], () => stop("The hotel asks you to wait"));
ext.on("disconnect", () => stop("Disconnected"));
// Leaving ends the dancing by itself, and nothing more is sent to the room you were in or go to.
onVisit((named) => {
  if (named) return;
  if (run) run.dancing = run.effect = false;
  stop("You left the room");
});
ext.own(() => stop());

ext.parts = { ...ext.parts, shows, playing, play, stop, toggle };
