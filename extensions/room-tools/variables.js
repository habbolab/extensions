const ext = oc.extension();
const { turn, store, hotel } = ext.parts;

const plain = (id) => id === "0" || id === "n" || id.startsWith("-") || id.startsWith("~");

// Every variable of the room, by id.
async function readVariables() {
  await turn("other");
  const found = new Map();
  await new Promise((done, failed) => {
    let gone = false;
    const finish = (error) => {
      if (gone) return;
      gone = true;
      off();
      late();
      if (error) failed(error);
      else done();
    };
    const late = ext.setTimeout(() => finish(new Error("The hotel does not give the variables of this room")), 8000);
    const off = ext.packets.intercept("in", "WiredAllVariablesDiffs", ({ values }) => {
      for (const variable of values.addedOrUpdated?.keys?.() ?? []) {
        const each = variable?.variableId === undefined ? values.addedOrUpdated.get(variable) : variable;
        if (each?.variableId !== undefined) found.set(each.variableId, { id: each.variableId, name: each.variableName, target: each.variableTarget });
      }
      if (values.isLastChunk) finish();
    });
    oc.send("WiredGetAllVariablesDiffs");
  });
  return found;
}

async function readHolders(id) {
  await turn("other");
  const reply = ext.packets.waitFor("in", "WiredAllVariableHolders", { timeout: 5000 });
  oc.send("WiredGetAllVariableHolders", id);
  const answer = await reply.catch(() => null);
  const holders = answer?.values.variableInfoAndHolders?.holders;
  if (!holders) return [];
  if (holders.getKeys) return holders.getKeys().map((key) => [key, holders.getValue(key)]);
  return holders instanceof Map ? [...holders] : Object.entries(holders).map(([key, value]) => [Number(key), value]);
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

Object.assign(ext.parts, { readVariables, readHolders, rememberVariables: remember, between, Names });
