const ext = oc.extension();

const CHARS = 24;
const COLOURS = [["3f9b4c", "Green"], ["2f6fb0", "Blue"], ["c0392b", "Red"], ["c27c0e", "Orange"], ["7a5bb5", "Purple"], ["c2528b", "Pink"], ["666666", "Grey"], ["222222", "Black"]];
const FRIENDS = "friends";

// People: { key, name, id, hotel, figure, text, colour, group }. A group gives all in it its text and colour.
const kept = ext.state({ people: [], groups: [{ id: FRIENDS, name: "Friends", text: "Friend", colour: "3f9b4c", on: false }], next: 1 }, { persist: true });

const hotel = () => oc.session?.server ?? "";
const lower = (name) => String(name).trim().toLowerCase();
// An id stays when the name changes. Somebody added by name gets one once seen.
const personOf = ({ id, name }) =>
  kept.people.find((person) => person.hotel === hotel() && (person.id && id ? person.id === id : lower(person.name) === lower(name)));
const groupOf = (id) => kept.groups.find((group) => group.id === id);
// What stands above somebody, as { text, colour }, or null. `friends` has the names of your friends in lower case.
function labelOf(user, friends = new Set()) {
  const person = personOf(user);
  const source = person ? (groupOf(person.group) ?? person) : friends.has(lower(user.name)) ? groupOf(FRIENDS) : null;
  return source?.text && source.on !== false ? { text: source.text, colour: source.colour } : null;
}

const put = (person, changes) => (kept.people = kept.people.map((each) => (each === person ? { ...each, ...changes } : each)));
function addPerson({ id = 0, name, figure = "" }) {
  if (!lower(name)) return null;
  const found = personOf({ id, name });
  if (found) return found;
  const person = { key: kept.next++, id, name: String(name).trim(), hotel: hotel(), figure, text: "Marked", colour: "c27c0e", group: "" };
  kept.people = [...kept.people, person];
  return person;
}
const removePerson = (person) => (kept.people = kept.people.filter((each) => each !== person));
// Keeps ids, names and looks as they are now.
function learn(users) {
  for (const { id, name, figure } of users) {
    const person = personOf({ id, name });
    if (person && (person.id !== id || person.name !== name || person.figure !== figure)) put(person, { id, name, figure });
  }
}

const putGroup = (group, changes) => (kept.groups = kept.groups.map((each) => (each === group ? { ...each, ...changes } : each)));
function addGroup(name) {
  const words = String(name).trim().slice(0, CHARS);
  if (!words) return null;
  const found = kept.groups.find((group) => lower(group.name) === lower(words));
  if (found) return found;
  const group = { id: `group ${kept.next++}`, name: words, text: words, colour: "2f6fb0", on: true };
  kept.groups = [...kept.groups, group];
  return group;
}
function removeGroup(group) {
  if (group.id === FRIENDS) return;
  kept.people = kept.people.map((person) => (person.group === group.id ? { ...person, group: "" } : person));
  kept.groups = kept.groups.filter((each) => each !== group);
}

ext.parts = { ...ext.parts, CHARS, COLOURS, FRIENDS, kept, lower, personOf, groupOf, labelOf, put, addPerson, removePerson, learn, putGroup, addGroup, removeGroup };
