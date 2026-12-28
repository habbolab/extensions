const ext = oc.extension();
const { turn } = ext.parts;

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

ext.parts = { ...ext.parts, readVariables };
