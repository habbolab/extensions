const ext = oc.extension();
const { SNAPSHOTS, KINDS, readBoxes, run, tick, stayWhile, room, watchRoom, changes, stacks, shortName } = ext.parts;

// What the boxes hold, as far as it was asked for in this room.
const read = new Map();
const silent = new Set();
let names = new Map();
let asked = false;
watchRoom((type, item) => {
  if (type === "remove") read.delete(item.id);
  if (type !== "room" || room.floor.size) return;
  read.clear();
  silent.clear();
  names = new Map();
  asked = false;
});
ext.packets.intercept("out", ["UpdateTrigger", "UpdateAction", "UpdateCondition", "UpdateAddon", "UpdateSelector", "UpdateVariable"], ({ args: [id] }) => read.delete(id));

// The client asks for the names of variables itself when a box is opened, and keeps them.
const askNames = () => {
  if (asked) return;
  asked = true;
  const here = ext.game.room?.id;
  ext.game.engine?.roomEvents?.variablesSynchronizer?.getAllVariables(ext.guard((variables) => {
    if (ext.game.room?.id !== here) return;
    for (const { variableId, variableName } of variables) names.set(String(variableId), variableName);
    changes.stacks++;
  }, "the names of variables"), false);
};
async function readAll(ids) {
  const here = ext.game.room?.id;
  if (!here) throw new Error("Go into a room first");
  askNames();
  const kinds = new Map(stacks().flatMap(({ boxes }) => boxes).map(({ id, name }) => [id, name]));
  await run("Reading", ["Boxes"], async (step) => {
    stayWhile(() => ext.game.room?.id === here && !room.leaving);
    await step("Boxes", ids.length);
    const boxes = await readBoxes(ids, { seen: tick, missed: (id) => silent.add(id) });
    for (const box of boxes) {
      silent.delete(box.id);
      read.set(box.id, { ...box, name: kinds.get(box.id) ?? box.name });
      if (box.variable && box.text) names.set(String(box.variable), box.text);
    }
  });
}

// `s12-34-5` is part 5 of variable 12, made by box 34.
const PART = /^s(-?\d+)-(-?\d+)-(.+)$/;
const variablesOf = ({ vars }) =>
  vars.filter((id) => id && id !== "0" && id !== "n").map((id) => {
    const [main] = String(id).split("\t");
    const [, whole, , part] = PART.exec(main) ?? [];
    return names.get(main) ?? (whole ? `${names.get(whole) ?? "variable"} ${part}` : `variable ${main}`);
  });
const furniOf = ({ items, items2 }) => items.length + items2.length;
const textOf = ({ name, text }) => (SNAPSHOTS.has(name) ? "" : text.replace(/\s+/g, " ").trim());
const waitOf = ({ delay }) => (delay > 0 ? `after ${delay / 2} s` : "");
const holds = (id) => {
  const box = read.get(id);
  if (!box) return silent.has(id) ? "No answer" : "";
  const furni = furniOf(box);
  return [textOf(box), ...variablesOf(box), furni && `${furni} furni`, waitOf(box)].filter(Boolean).join(", ") || "-";
};

const has = (words, ...texts) => texts.some((text) => String(text ?? "").toLowerCase().includes(words));
const matches = (box, words, kind) => (!kind || box.kind === kind) && (!words || has(words, shortName(box.name), box.name, ...KINDS[box.kind], holds(box.id)));
const find = (find, kind) => {
  const words = find.trim().toLowerCase();
  return stacks().map((stack) => ({ ...stack, found: stack.boxes.filter((box) => matches(box, words, kind) || (words && has(words, `${stack.x}, ${stack.y}`))) })).filter(({ found }) => found.length);
};
const asText = (list) =>
  list.map(({ x, y, boxes }) => [`Tile ${x}, ${y}`, ...boxes.map(({ id, name, kind, z }) => [`  ${(z / 100).toFixed(2)}`, KINDS[kind][0], shortName(name), holds(id)].filter(Boolean).join("\t"))].join("\n")).join("\n\n");

Object.assign(ext.parts, { read, silent, readAll, variablesOf, furniOf, textOf, waitOf, holds, find, asText });
