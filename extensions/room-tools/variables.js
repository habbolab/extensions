const ext = oc.extension();
const { turn, store, hotel, readVariables } = ext.parts;

const plain = (id) => id === "0" || id === "n" || id.startsWith("-") || id.startsWith("~");

// Which furni hold a variable, as [id, value]. The client gives a list of objects. Copies from before 1.3.1 kept those
// as they were, with their place in the list for an id.
const pairsOf = (holders) => {
  const list = Array.isArray(holders) ? holders : holders?.getKeys ? holders.getKeys().map((key) => [key, holders.getValue(key)]) : holders instanceof Map ? [...holders] : Object.entries(holders ?? {});
  return list.map((each) => {
    const holder = Array.isArray(each) ? each[1] : each;
    return holder && typeof holder === "object" ? [Number(holder.objectId ?? holder._objectId), Number(holder.value ?? holder._value)] : [Number(each[0]), Number(holder)];
  });
};
// Gives null when the hotel does not answer.
async function readHolders(id) {
  for (let at = 0; at < 3; at++) {
    await turn("other");
    const reply = ext.packets.waitFor("in", "WiredAllVariableHolders", { timeout: 5000, where: ({ values }) => values.variableInfoAndHolders?.variable?.variableId === id });
    oc.send("WiredGetAllVariableHolders", id);
    const answer = await reply.catch(() => null);
    if (answer) return pairsOf(answer.values.variableInfoAndHolders.holders);
  }
  return null;
}

// Names and ids of the shared variables of a hotel, to find the same variable on another one.
async function remember(names, where = hotel()) {
  const known = (await store.get("variables", where)) ?? { id: where, names: {} };
  await store.put("variables", { ...known, names: { ...known.names, ...names }, at: Date.now() });
}
async function between(record) {
  if (!record.hotel || record.hotel === hotel()) return null;
  const [there, here] = [await store.get("variables", record.hotel), await store.get("variables", hotel())];
  const byId = new Map(Object.entries({ ...there?.names, ...record.wired?.names }).map(([name, id]) => [String(id), name]));
  return (id, label) => here?.names[byId.get(String(id)) ?? label] ?? null;
}

// Gives the ids of the copy the ids they have here. `s12-34-5` is part 5 of variable 12, made by box 34.
class Names {
  constructor({ ids, abroad = null, same = true, keep = false }) {
    Object.assign(this, { ids, abroad, same, keep, known: new Map(), lost: new Set() });
  }
  learn(old, now) {
    if (old && now) this.known.set(String(old), String(now));
  }
  one(id) {
    return this.known.get(id) ?? this.abroad?.(id) ?? null;
  }
  of(id, box) {
    const [main, tail] = String(id).split("\t");
    const end = tail === undefined ? "" : `\t${tail}`;
    if (plain(main)) return id;
    const part = /^s(-?\d+)-(-?\d+)-(.+)$/.exec(main);
    if (part) return `s${this.one(part[1]) ?? part[1]}-${this.ids.get(Number(part[2])) ?? part[2]}-${part[3]}${end}`;
    const found = this.one(main);
    if (found) return found + end;
    if (box.name === "wf_var_reference") {
      if (this.same) return id;
      const other = this.abroad?.(main, box.text);
      if (other) return other;
    }
    if (this.keep) return id;
    this.lost.add(main);
    return box.name === "wf_var_reference" ? null : "0";
  }
  ready(box) {
    return box.vars.every((id) => {
      const [main] = String(id).split("\t");
      const part = /^s(-?\d+)-/.exec(main);
      return plain(main) || this.one(part ? part[1] : main) !== null || box.name === "wf_var_reference";
    });
  }
}

Object.assign(ext.parts, { readHolders, pairsOf, rememberVariables: remember, between, Names });
