const ext = oc.extension();
const { xml, View, ACTIONS, BUTTONS, DEFAULTS, settings, status, isWalking, onPress } = ext.parts;
const { INK, CARD, heading, menu, checkbox, table, action, about } = xml;

const state = ext.state({ button: 0 });

const actionOf = (button) => (isWalking(button) ? "Walk" : ACTIONS[settings.buttons[button] ?? ""]?.[0]);
const assign = (button, value) => (settings.buttons = { ...settings.buttons, [button]: value });
const actionRef = {
  get: () => (isWalking(state.button) ? "walk" : (settings.buttons[state.button] ?? "")),
  set: (value) => value !== "walk" && assign(state.button, value),
};
const choices = () => (isWalking(state.button) ? [["walk", "Walk"]] : Object.entries(ACTIONS).map(([id, [name]]) => [id, name]));

const page = {
  xml: (w, h) => {
    const top = CARD + 62;
    return about(0, 0, w, "button", "avatar") +
      heading(2, CARD + 8, "Does") + menu(0, CARD + 28, 200, "does") +
      checkbox(212, CARD + 29, 150, "stick", "Walk with stick") + checkbox(368, CARD + 29, 150, "dpad", "Walk with d-pad") +
      table(0, top, w, h - top - 34, "buttons") +
      action(w - 120, h - 28, 120, "defaults", "Defaults", "", 26);
  },
  setUp(view) {
    view.menu("does", choices, actionRef);
    view.box("stick", settings.ref("stick"));
    view.box("dpad", settings.ref("dpad"));
    view.onClick("defaults", () => (settings.buttons = { ...DEFAULTS }));
    view.table("buttons", [["Button", ([, name]) => name, 0.5], ["Does", ([at]) => actionOf(at), 0.5]], ([at]) => at, ([at]) => (state.button = at));
  },
  draw(view) {
    const at = state.button;
    const given = !isWalking(at) && settings.buttons[at];
    view.card("button", {
      figure: ext.game.me?.figure,
      title: BUTTONS[at],
      from: actionOf(at),
      status: status.name ? "Connected" : "No controller",
      tone: status.name ? INK.green : INK.grey,
      buttons: given ? [["Try", ACTIONS[given][1]], ["Clear", () => assign(at, "")]] : [],
    });
    const rows = BUTTONS.map((name, each) => [each, name]);
    view.tables.buttons.show(rows, rows[at]);
  },
};

const view = new View({
  id: "controller",
  title: "Controller",
  command: ":controller",
  pages: { controller: page },
  head: () => ["Controller", status.name || "No controller"],
  watch: [settings, status, state],
});
onPress((button) => {
  if (!view.isOpen || !BUTTONS[button]) return false;
  state.button = button;
  return true;
});
