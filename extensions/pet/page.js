const ext = oc.extension();
const { View, xml, KINDS, kept, now, renew, treat, come, load, coloursOf, lookOf, personOf, portrait, roomId, onVisit } = ext.parts;
const { about, heading, menu, CARD } = xml;

const picture = ext.state({ key: "", address: "" });
const nameOf = (kind) => KINDS.find(([id]) => id === kind)?.[1] ?? "Dog";
if (!KINDS.some(([id]) => id === kept.kind)) kept.kind = "dog";

function set(changes) {
  Object.assign(kept, changes);
  renew();
}

// The card shows a pet as the client draws it, and a person as their avatar.
function portraitOf(look) {
  if (!look || look.type === "user") return "";
  if (picture.key !== look.figure) {
    picture.key = look.figure;
    portrait(look, (address) => picture.key === look.figure && (picture.address = address));
  }
  return picture.address;
}

const loaded = () => {
  renew();
  view.render();
};

const pages = {
  pet: {
    xml(w, h) {
      const half = Math.floor((w - 8) / 2);
      return (
        about(0, 0, w, "pet") + about(0, 0, w, "person", "avatar") +
        heading(2, CARD + 8, "Companion") + menu(0, CARD + 28, half, "kind") +
        heading(half + 10, CARD + 8, "Colour", "colour_head") + menu(half + 8, CARD + 28, half, "colour")
      );
    },
    setUp(view) {
      view.menu("kind", KINDS, { get: () => kept.kind, set: (kind) => set({ kind, colour: 0 }) });
      view.menu("colour", () => coloursOf(kept.kind).map((_, n) => [n, `Colour ${n + 1}`]), { get: () => kept.colour, set: (colour) => set({ colour }) });
    },
    draw(view) {
      const person = Boolean(personOf(kept.kind));
      if (ext.game.engine && !person) load(kept.kind, loaded);
      const look = ext.game.engine && lookOf(kept.kind, kept.colour);
      view.show("pet_card", !person);
      view.show("person_card", person);
      view.show("colour", !person);
      view.show("colour_head", !person);
      const colours = coloursOf(kept.kind).length;
      view.card(person ? "person" : "pet", {
        picture: portraitOf(look),
        figure: person ? look?.figure : undefined,
        title: nameOf(kept.kind),
        from: colours ? `Colour ${(kept.colour % colours) + 1} of ${colours}` : "",
        status: !kept.on ? "" : !roomId() ? "Waiting for a room" : now.here ? "With you" : "On the way",
        counts: kept.on ? now.doing : "",
        buttons: [
          [kept.on ? "Send away" : "Call", () => (kept.on = !kept.on)],
          now.here ? ["Treat", treat] : null,
          now.here ? ["Come here", come] : null,
        ],
      });
    },
  },
};

const view = new View({
  id: "pet",
  title: "Companion",
  width: 520,
  height: 340,
  command: ":pet",
  pages,
  head: () => ["Companion", kept.on ? nameOf(kept.kind) : "Away"],
  watch: [ext.game, kept, now, picture, { watch: onVisit }],
});
ext.parts.petLoaded = loaded;
ext.parts.view = view;
