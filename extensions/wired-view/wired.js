const ext = oc.extension();
const { turn, send, each, room, sleep, ANSWER } = ext.parts;

const KINDS = { trg: "trigger", act: "effect", cnd: "condition", xtra: "addon", slc: "selector", var: "variable" };
const ANSWERS = { WiredFurniTrigger: "trigger", WiredFurniAction: "effect", WiredFurniCondition: "condition", WiredFurniAddon: "addon", WiredFurniSelector: "selector", WiredFurniVariable: "variable" };
const kindOf = (name) => KINDS[/^wf_(trg|act|cnd|xtra|slc|var)_/.exec(name)?.[1]] ?? null;

// What a box stores of these are the furni as they were when it was saved, so they have to be so again.
const SNAPSHOTS = new Set(["wf_act_match_to_sshot", "wf_cnd_match_snapshot", "wf_cnd_not_match_snap", "wf_trg_stuff_state"]);
// The names these give have to be free in their stack while they are saved.
const NAMED = new Set(["wf_xtra_text_output_variable", "wf_xtra_text_output_username", "wf_xtra_text_output_furni_name", "wf_xtra_text_input_variable", "wf_trg_receive_dataframe"]);

const list = (value) => Array.from(value ?? []);
const boxOf = (kind, def) => {
  const { furniVariableInfo, userVariableInfo, globalVariableInfo } = def.wiredContext ?? {};
  const own = kind === "variable" ? (furniVariableInfo ?? userVariableInfo ?? globalVariableInfo) : null;
  return {
    id: def.id,
    kind,
    name: room.floor.get(def.id)?.name ?? "",
    ints: list(def.intParams),
    usual: list(def.defaultIntParams),
    text: def.stringParam ?? "",
    items: list(def.stuffIds),
    items2: list(def.stuffIds2),
    vars: list(def.variableIds),
    furniFrom: list(def.furniSourceTypes),
    usersFrom: list(def.userSourceTypes),
    most: def.furniLimit,
    ...(kind === "effect" && { delay: def.delayInPulses ?? 0 }),
    ...(kind === "condition" && { quantifier: def.quantifierCode ?? 0 }),
    ...(kind === "selector" && { filter: def.isFilter, invert: def.isInvert }),
    ...(own?.variable && { variable: own.variable.variableId, value: own.value }),
  };
};

const waiting = new Map();
ext.packets.intercept("in", Object.keys(ANSWERS), (message) => {
  const def = message.values.def;
  const asked = waiting.get(def?.id);
  if (!asked) return;
  message.block();
  waiting.delete(def.id);
  const box = boxOf(ANSWERS[message.name], def);
  for (const done of asked) done(box);
});

async function readBox(id, tries = 3) {
  for (let at = 0; at < tries; at++) {
    await turn("open");
    const box = await new Promise((done) => {
      const asked = waiting.get(id) ?? new Set();
      waiting.set(id, asked.add(done));
      ext.setTimeout(() => {
        asked.delete(done);
        if (!asked.size && waiting.get(id) === asked) waiting.delete(id);
        done(null);
      }, 1500 + at * 1500);
      oc.send("Open", id);
    });
    if (box) return box;
  }
  return null;
}
async function readBoxes(ids, { seen, missed } = {}) {
  const boxes = [];
  await each(ids, 6, async (id) => {
    const box = await readBox(id);
    if (box) boxes.push(box);
    else missed?.(id);
    seen?.();
  });
  return boxes;
}

const MESSAGES = {
  trigger: ["UpdateTrigger", () => []],
  addon: ["UpdateAddon", () => []],
  variable: ["UpdateVariable", () => []],
  effect: ["UpdateAction", ({ delay = 0 }) => [delay]],
  condition: ["UpdateCondition", ({ quantifier = 0 }) => [quantifier]],
  selector: ["UpdateSelector", ({ filter = false, invert = false }) => [Boolean(filter), Boolean(invert)]],
};

// Box kinds changed over the years. A copy with other numbers of values than a box has now gets the usual ones there.
const fit = (values, usual) => usual.map((value, at) => values[at] ?? value);
const COUNTS = { furni_source_count: "furniFrom", user_source_count: "usersFrom", variable_count: "vars" };

// The hotel answers in order, and does not say which box it is about.
const saving = [];
ext.packets.intercept("in", ["WiredSaveSuccess", "WiredValidationError"], ({ name, values }) => saving.shift()?.(name === "WiredSaveSuccess" ? "" : String(values.localizationKey ?? "Refused")));

async function saveOnce(box) {
  const [name, own] = MESSAGES[box.kind];
  await turn("save");
  return new Promise((done) => {
    saving.push(done);
    ext.setTimeout(() => {
      const at = saving.indexOf(done);
      if (at >= 0) saving.splice(at, 1);
      done(null);
    }, ANSWER);
    oc.send(name, box.id, box.ints, box.vars, box.text, box.items.slice(0, box.most || 100), box.items2, ...own(box), box.furniFrom, box.usersFrom);
  });
}
// Gives "" or why it was refused. The usual is a box of the same kind as it is here.
async function saveBox(box, usual, tries = 4) {
  let now = { ...box, most: usual.most, ints: box.ints.length < usual.usual.length ? fit(box.ints, usual.usual) : box.ints };
  let why = null;
  for (let at = 0; at < tries && why !== ""; at++) {
    why = await saveOnce(now);
    if (!why) continue;
    const field = COUNTS[Object.keys(COUNTS).find((part) => why.includes(part))];
    if (!field || now[field].length === usual[field].length) return why;
    now = { ...now, [field]: fit(now[field], usual[field]) };
  }
  return why ?? "No answer";
}

const sorted = (ids) => [...ids].sort((a, b) => a - b).join();
const begins = (is, wanted) => is.slice(0, wanted.length).join() === wanted.slice(0, is.length).join();
// Whether a box holds what it has to. The text of a snapshot is made by the hotel.
const sameBox = (is, wanted) =>
  (SNAPSHOTS.has(is.name) || is.text === wanted.text) &&
  ["ints", "vars", "furniFrom", "usersFrom"].every((key) => begins(is[key], wanted[key])) &&
  ["delay", "quantifier", "filter", "invert"].every((key) => is[key] === wanted[key]) &&
  sorted(is.items) === sorted(wanted.items.slice(0, is.most || 100)) &&
  sorted(is.items2) === sorted(wanted.items2);

// The variables of a furni: 0 sets one, 1 makes one, 2 takes one away.
const SET = 0;
const MAKE = 1;
const TAKE = 2;
const POSITION = "-125";
const TURN = "-122";
const ALTITUDE = "-123";
const STATE = "-110";
const asObject = (values) => {
  if (values?.getKeys) return Object.fromEntries(values.getKeys().map((key) => [String(key), values.getValue(key)]));
  if (values instanceof Map) return Object.fromEntries([...values].map(([key, value]) => [String(key), value]));
  return { ...values };
};
async function askObject(kind, id, name, args, tries = 3) {
  for (let at = 0; at < tries; at++) {
    await turn(kind);
    const reply = ext.packets.waitFor("in", "WiredVariablesForObject", { timeout: ANSWER + at * 1000, where: ({ values }) => values.data?.objectId === id });
    oc.send(name, ...args);
    const answer = await reply.catch(() => null);
    if (answer) return asObject(answer.values.data.variableValues);
  }
  return null;
}
const readObject = (id) => askObject("other", id, "WiredGetVariablesForObject", [0, id]);
async function setObject(id, key, value, how = SET) {
  for (let at = 0; at < 3; at++) {
    const now = await askObject("set", id, "WiredSetObjectVariableValue", [0, id, key, value, how]);
    if (!now) return false;
    if (how === TAKE ? !(key in now) : Number(now[key]) === Number(value)) return true;
    if (how === SET && !(key in now)) how = MAKE;
  }
  return false;
}
const setAltitude = (id, z) => setObject(id, ALTITUDE, Math.round(z * 100));
const setState = (id, state) => setObject(id, STATE, state);

async function moveTo(id, { x, y, z, dir }) {
  const item = room.floor.get(id);
  if (!item) return false;
  if (item.x !== x || item.y !== y || item.dir !== dir) {
    for (let at = 0; at < 3 && (item.x !== x || item.y !== y || item.dir !== dir); at++) {
      await send("move", "MoveObject", id, x, y, dir);
      for (let wait = 0; wait < 12 && (item.x !== x || item.y !== y || item.dir !== dir); wait++) await sleep(60);
    }
    if (item.x !== x || item.y !== y) return false;
  }
  return Math.abs(item.z - z) < 0.006 || setAltitude(id, z);
}

Object.assign(ext.parts, { kindOf, SNAPSHOTS, NAMED, readBox, readBoxes, saveBox, sameBox, readObject, setObject, setAltitude, setState, moveTo, SET, MAKE, TAKE, POSITION, TURN });
