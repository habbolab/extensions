const ext = oc.extension();
const { options, isMe } = ext.parts;

const KINDS = { 1: "user", 2: "pet", 3: "bot", 4: "bot" };
const SWITCHES = { user: "users", pet: "pets", bot: "bots" };
const always = ext.list("always", { persist: true });

// A name can change, an id can not. Somebody added by name gets an id once they are seen.
const same = (a, b) => (a.kind ?? "user") === (b.kind ?? "user") && (a.id && b.id ? a.id === b.id : a.name.toLowerCase() === b.name.toLowerCase());
const entryOf = (person) => always.find((entry) => same(entry, person));
const personOf = ({ webID, name, type }) => ({ id: webID, name, kind: KINDS[type] ?? "user" });
const isHidden = (data) => {
  if (!data || isMe(data)) return false;
  const person = personOf(data);
  return options[SWITCHES[person.kind]] || Boolean(entryOf(person));
};
const hide = ({ id = 0, name, kind = "user" }) => {
  const person = { id, name: name.trim(), kind };
  if (!person.name || entryOf(person)) return;
  always.push(person);
  learn();
};
const show = (person) => always.remove((entry) => same(entry, person));
const learn = () => {
  for (const { id, name, kind } of ext.game.room?.users ?? []) {
    const entry = entryOf({ id, name, kind });
    if (entry && (entry.id !== id || entry.name !== name)) always.update(entry, { id, name });
  }
};
ext.game.watch(() => always.length && learn());

ext.wrap("AvatarInfoWidget", "showUserName", function (next, data, ...rest) {
  return isHidden(data) ? undefined : next(data, ...rest);
});

Object.assign(ext.parts, { always, entryOf, isHidden, hide, show });
