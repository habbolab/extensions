const ext = oc.extension();
const { kindOf, sizeOf, titleOf } = ext.parts;

const PICKS = 100;
const PICKS_2 = 101;
// Boxes that have nothing to work on without a picked furni. Others do with the one of the trigger, or with none.
const PICKY = /^wf_(trg_(walks_on_furni|walks_off_furni|click_furni|state_changed|stuff_state|recv_signal)|cnd_(not_)?(trggrer_on(_frn)?|match_snap(shot)?|furnis_hv_avtrs|hv_avtrs|furni_on|has_furni_on|stuff_is)|cnd_has_altitude|act_(neg_)?(toggle_state|toggle_to_rnd|match_to_sshot|move_rotate|move_furni_to|teleport_to|set_altitude|send_signal|call_stacks))$/;
const NEVER_JUDGED = /^wf_cnd_(not_)?(actor|trggrer|triggerer|in_team|wearing|in_group|has_handitem|user|valid_moves|slc)/;

const shortName = (name) => titleOf(name).replace(/^(?:ancient )?(?:wired|variable)\b[^:]*:\s*/i, "");
const isCustom = (id) => /^\d+$/.test(id) && id !== "0";
const covers = ({ name, x, y, dir }, at) => {
  const [w, h] = sizeOf(name, dir);
  return at.x >= x && at.x < x + w && at.y >= y && at.y < y + h;
};
const overlaps = (a, b) => {
  const [w, h] = sizeOf(b.name, b.dir);
  return Array.from({ length: w * h }, (_, at) => ({ x: b.x + (at % w), y: b.y + Math.floor(at / w) })).some((tile) => covers(a, tile));
};
const spot = ({ x, y }) => `${x}, ${y}`;
const date = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const passes = [(a, b) => a < b, (a, b) => a === b, (a, b) => a > b, (a, b) => a <= b, (a, b) => a !== b, (a, b) => a >= b];

// What a condition is from how the room is now: a reason when it is false, or null when it is not or can not be told.
//   picked  the furni the box picked that are in the room, room { floor, users, now }, values id -> variables of a furni
function falseNow(box, picked, { floor, users, now }, values) {
  const { name, ints } = box;
  const all = [...floor.values()];
  if (name === "wf_cnd_user_count_in" || name === "wf_cnd_not_user_count") {
    const [min, max] = ints;
    const count = users.filter(({ kind }) => kind === "user").length;
    const inside = count >= min && count <= max;
    return inside === (name === "wf_cnd_user_count_in") ? null : `${count} users here, it asks ${inside ? "not " : ""}${min} to ${max}`;
  }
  if (name === "wf_cnd_date_rng_active") {
    if (ints.length && now / 1000 < ints[0]) return `Starts on ${date(ints[0])}`;
    return ints.length > 1 && now / 1000 > ints[1] ? `Ended on ${date(ints[1])}` : null;
  }
  // The rest looks at picked furni only. With another source it depends on what starts the stack.
  if (box.furniFrom[0] !== PICKS || !picked.length) return null;
  const on = (item, kinds) => users.some((user) => (!kinds || user.kind === kinds) && covers(item, user));
  const under = (item) => all.some((other) => other.id !== item.id && other.z > item.z && overlaps(item, other));
  switch (name) {
    case "wf_cnd_furnis_hv_avtrs":
      return picked.some((item) => on(item)) ? null : "Nobody is on the picked furni";
    case "wf_cnd_not_hv_avtrs":
      return picked.every((item) => on(item, "user")) ? "Somebody is on every picked furni" : null;
    case "wf_cnd_has_furni_on":
      return picked.some(under) ? null : "Nothing is on the picked furni";
    case "wf_cnd_not_furni_on":
      return picked.every(under) ? "Something is on every picked furni" : null;
    case "wf_cnd_has_altitude": {
      const [wanted, how] = ints;
      const test = passes[[0, 1, 2][how]];
      return !test || picked.some(({ z }) => test(Math.round(z * 100), wanted)) ? null : "No picked furni is at that height";
    }
    case "wf_cnd_has_var":
    case "wf_cnd_neg_has_var": {
      const id = box.vars[0];
      if (ints[0] !== 0 || !isCustom(id) || picked.some((item) => !values.has(item.id))) return null;
      const having = picked.filter((item) => id in values.get(item.id)).length;
      if (name === "wf_cnd_has_var") return having ? null : "No picked furni has the variable";
      return having === picked.length ? "Every picked furni has the variable" : null;
    }
    case "wf_cnd_var_val_match": {
      const [target, how, option, , wanted] = ints;
      const id = box.vars[0];
      if (target !== 0 || option !== 0 || !passes[how] || !isCustom(id) || picked.some((item) => !values.has(item.id))) return null;
      return picked.some((item) => id in values.get(item.id) && passes[how](Number(values.get(item.id)[id]), wanted)) ? null : "No picked furni passes the comparison";
    }
  }
  return null;
}

// The furni a snapshot condition picked that are not as they were saved. Height is left out, as its unit is not sure.
function snapshot(box, floor) {
  const parts = box.text.split(";").map((part) => part.split(","));
  if (parts.some((part) => part.length !== 6)) return null;
  const held = parts.filter(([id]) => floor.has(Number(id)));
  const differ = held.filter(([id, state, dir, x, y]) => {
    const item = floor.get(Number(id));
    return [[state, item.state], [dir, item.dir], [x, item.x], [y, item.y]].some(([saved, is]) => saved !== "N" && saved !== String(is));
  });
  return { held: held.length, differ: differ.length, height: held.some((part) => part[5] !== "N") };
}

// What is wrong with a stack. Levels: "stops" for what can not work as it is, "false" for what is false now,
// "note" for what can only be told apart by running it.
//   stack   the boxes read, missed the ids that did not answer
//   others  { boxes, all }: the signal senders and stack callers of the room that were read, and if that is every one
//   room    { floor, wall, users, owner, now }, variables the ids of the room or null, values as above
function check({ stack, missed = [], others = { boxes: [], all: false }, room, variables = null, values = new Map() }) {
  const found = [];
  const say = (level, box, text) => found.push({ level, box: box ? shortName(box.name) : "Stack", text });
  const { floor, wall, users } = room;
  if (missed.length) say("note", null, `${missed.length} boxes did not answer`);
  const of = (kind) => stack.filter((box) => box.kind === kind);
  const [triggers, effects, conditions] = ["trigger", "effect", "condition"].map(of);
  const has = (part) => stack.some(({ name }) => part.test(name));
  const bots = new Set(users.filter(({ kind }) => kind === "bot").map(({ name }) => name.toLowerCase()));
  const tiles = stack.map(({ id }) => floor.get(id)).filter(Boolean);
  const touches = (ids) => ids.some((id) => floor.has(id) && tiles.some((box) => covers(floor.get(id), box)));

  if (!missed.length && (effects.length || conditions.length || triggers.length)) {
    if (!effects.length) say("stops", null, "No effect in this stack");
    if (!triggers.length) {
      const calls = others.boxes.filter(({ name }) => /_call_stacks$/.test(name));
      const caller = calls.find((box) => box.furniFrom[0] === PICKS && touches(box.items));
      if (caller) say("note", null, `Runs when called from ${spot(floor.get(caller.id) ?? {})}`);
      else if (others.all && calls.every((box) => box.furniFrom[0] === PICKS)) say("stops", null, "No trigger, and nothing calls it");
      else say("note", null, "No trigger. Another stack may call it");
    }
  }

  for (const box of stack) {
    const [first, second] = [box.furniFrom.includes(PICKS), box.furniFrom.includes(PICKS_2)];
    const gone = [...box.items, ...box.items2].filter((id) => !floor.has(id) && !wall.has(Math.abs(id))).length;
    if (gone) say("stops", box, `${gone} picked furni ${gone === 1 ? "is" : "are"} not in the room`);
    if (PICKY.test(box.name) && ((first && box.furniFrom[0] === PICKS && !box.items.length) || (second && !box.items2.length))) say("stops", box, "No furni is picked");
    if (variables && box.name !== "wf_var_reference" && box.vars.some((id) => isCustom(id) && !variables.has(id))) say("stops", box, "Its variable is gone");
    if (box.name === "wf_trg_says_something") {
      if (!box.text && box.ints[1] !== 2) say("stops", box, "No word is set");
      if (box.ints[2] && !room.owner) say("note", box, "Only the owner can say it");
    }
    if (/^wf_(act_bot|trg_bot)_/.test(box.name)) {
      const bot = box.text.split("\t")[0];
      if (bot && !bots.has(bot.toLowerCase())) say("false", box, `No bot named ${bot} here`);
    }
    if (box.name === "wf_trg_recv_signal" && box.items.length) {
      const senders = others.boxes.filter(({ name }) => /_send_signal$/.test(name));
      const from = senders.find((sender) => sender.items.some((id) => box.items.includes(id)));
      if (from) say("note", box, `Signal is sent from ${spot(floor.get(from.id) ?? {})}`);
      else if (others.all && senders.every((sender) => sender.furniFrom[0] === PICKS)) say("stops", box, "Nothing sends to its antenna");
      else say("note", box, "No sender found for its antenna");
    }
    if (box.name === "wf_xtra_execution_limit") say("note", box, "Limits how often this stack runs");
    if (box.name === "wf_xtra_random" || box.name === "wf_xtra_unseen") say("note", box, "Runs only some of the effects");
    if (box.delay) say("note", box, `Waits ${box.delay / 2} seconds`);
  }

  for (const box of conditions) {
    const picked = box.items.map((id) => floor.get(id)).filter(Boolean);
    if (/match_snap/.test(box.name)) {
      const seen = snapshot(box, floor);
      if (!seen?.held) continue;
      const { held, differ, height } = seen;
      if (box.name === "wf_cnd_match_snapshot" && differ) say(differ === held ? "false" : "note", box, `${differ} of ${held} furni ${differ === 1 ? "differs" : "differ"} from the saved state`);
      if (box.name !== "wf_cnd_match_snapshot" && !differ && !height) say("false", box, "All picked furni match the saved state");
      continue;
    }
    const why = falseNow(box, picked, room, values);
    if (why) say("false", box, why);
    else if (NEVER_JUDGED.test(box.name)) say("note", box, "Depends on who or what starts it");
    else if (/^wf_cnd_(time_|counter_|match_(time|date)|team_)/.test(box.name)) say("note", box, "Depends on a clock or a game");
  }
  if (conditions.length && has(/^wf_xtra_or_eval$/)) say("note", null, "An add-on changes how conditions count");
  if (conditions.length && has(/^wf_act_neg_/)) say("note", null, "Some effects run when conditions fail");

  const order = { stops: 0, false: 1, note: 2 };
  return found.sort((a, b) => order[a.level] - order[b.level]);
}

// The stacks of a room: the boxes on each tile, from the bottom up.
function stacksOf(floor) {
  const stacks = new Map();
  for (const item of [...floor.values()].filter(({ name }) => kindOf(name)).sort((a, b) => a.z - b.z)) {
    const key = spot(item);
    const stack = stacks.get(key) ?? stacks.set(key, { key, x: item.x, y: item.y, boxes: [] }).get(key);
    stack.boxes.push(item);
  }
  return [...stacks.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

Object.assign(ext.parts, { check, stacksOf, shortName });
