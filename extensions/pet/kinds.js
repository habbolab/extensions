const ext = oc.extension();

// What a companion can be: the pets the client can draw, or a person.
const PETS = [
  ["dog", "Dog"], ["cat", "Cat"], ["terrier", "Terrier"], ["puppybaby", "Puppy"], ["kittenbaby", "Kitten"], ["pigletbaby", "Piglet"],
  ["bearbaby", "Bear cub"], ["terrierbaby", "Terrier pup"], ["bunnyeaster", "Bunny"], ["chicken", "Chicken"], ["frog", "Frog"], ["turtle", "Turtle"],
  ["spider", "Spider"], ["monkey", "Monkey"], ["pig", "Pig"], ["bear", "Bear"], ["lion", "Lion"], ["rhino", "Rhino"], ["croco", "Crocodile"],
  ["dragon", "Dragon"], ["horse", "Horse"], ["cow", "Cow"], ["gnome", "Gnome"], ["haloompa", "Haloompa"], ["pterosaur", "Pterosaur"], ["velociraptor", "Raptor"],
];
const PEOPLE = [
  ["you", "Looks like you", null],
  ["girl", "Girl with a bow", "hr-515-45.hd-600-1.ch-665-92.lg-700-82.sh-725-64.he-1610-92"],
  ["boy", "Boy with a cap", "hr-100-42.hd-180-2.ch-210-66.lg-270-82.sh-290-80.ha-1002-70"],
];
const KINDS = [...PETS, ...PEOPLE.map(([id, name]) => [id, name])];

const loader = () => ext.game.engine?.roomContentLoader;
const typeId = (kind) => ext.game.engine.configuration.getProperty("pet.configuration").split(",").indexOf(kind);
const personOf = (kind) => PEOPLE.find(([id]) => id === kind);
const vector = () => new (oc.class("Vector3d"))(90);

// The client loads a pet when it is first asked for, and only then knows its colours. `ready` runs once it does.
const asked = new Set();
function load(kind, ready) {
  if (personOf(kind) || asked.has(kind) || typeId(kind) < 0) return;
  asked.add(kind);
  const done = ext.guard(() => ready(), "loading a pet");
  const found = ext.game.engine.getPetImage(typeId(kind), 0, 0xffffff, vector(), 64, { imageReady: done, imageFailed: () => asked.delete(kind) });
  if (found.id === 0) ext.setTimeout(done, 0);
}
const coloursOf = (kind) => (personOf(kind) ? [] : (loader()?._petColors?.getValue(typeId(kind))?.getKeys() ?? []).map(Number));
const known = new Map();
function posturesOf(kind) {
  if (personOf(kind)) return ["std", "sit", "lay", "mv"];
  if (known.has(kind)) return known.get(kind);
  const postures = [...String(loader()?.getVisualizationXML(kind) ?? "").matchAll(/<posture id="([^"]+)"/g)].map(([, id]) => id);
  // Nothing yet while the pet is still loading.
  if (postures.length) known.set(kind, postures);
  return postures;
}

// What the room needs to draw one: its type, figure and gender.
function lookOf(kind, colour) {
  const person = personOf(kind);
  if (person) return { type: "user", figure: person[2] ?? ext.game.me?.figure ?? PEOPLE[1][2], gender: person[0] === "girl" ? "F" : (person[0] === "you" && ext.game.me?.gender) || "M" };
  const colours = coloursOf(kind);
  if (!colours.length) return null;
  return { type: kind, figure: `${typeId(kind)} ${colours[colour % colours.length]} ffffff` };
}

// Its picture for the window, as the client draws it.
function portrait(look, keep) {
  const show = (bitmap) => {
    const source = bitmap.getSyncedSurfaceCanvas();
    const card = Object.assign(document.createElement("canvas"), { width: 130, height: 106 });
    const pen = card.getContext("2d");
    pen.imageSmoothingEnabled = false;
    const times = Math.min(2, Math.floor(Math.min(130 / source.width, 106 / source.height))) || 1;
    pen.drawImage(source, Math.round((130 - source.width * times) / 2), Math.round((106 - source.height * times) / 2), source.width * times, source.height * times);
    keep(card.toDataURL());
  };
  const [type, palette] = look.figure.split(" ").map(Number);
  const found = ext.game.engine.getPetImage(type, palette, 0xffffff, vector(), 64, { imageReady: (_, bitmap) => show(bitmap), imageFailed: () => {} }, true, 0, null, "std");
  if (found.id === 0 && found.data) show(found.data);
}

ext.parts = { ...ext.parts, KINDS, load, coloursOf, posturesOf, lookOf, personOf, portrait };
