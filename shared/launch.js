const ext = oc.extension();

// What can be opened or run from outside it: the client's windows, those of extensions and chat commands.
const link = (address) => () => ext.ui.windowManager?.context?.createLinkEvent(address);
const CLIENT = [
  ["catalog", "Catalog", link("catalog/open")],
  ["builders", "Builders Club", link("catalog/warehouse")],
  ["inventory", "Inventory", link("inventory/open")],
  ["navigator", "Navigator", link("navigator/tab/hotel_view")],
  ["myworld", "My rooms", link("navigator/tab/me")],
  ["friends", "Friends list", link("friendlist/open")],
  ["looks", "Change your looks", link("avatareditor/open")],
  ["achievements", "Achievements", link("questengine/achievements")],
  ["camera", "Camera", link("camera/open")],
  ["extensions", "Extensions", () => oc.settings("extensions")],
  ["store", "Extension store", () => oc.settings("store")],
  ["updates", "Updates", () => oc.settings("updates")],
  ["settings", "openclient settings", () => oc.settings("settings")],
  ["packets", "Packet log", () => oc.packetLog.open()],
];
const clientWindows = () => CLIENT.map(([id, name, open]) => ({ id: `client:${id}`, name, open }));

const commandsIn = (text) => [...new Set(String(text ?? "").match(/(?<![\w/])[:;][a-z]+\b/g) ?? [])];

// The windows of the extensions that run, with the commands their description names.
const extensionWindows = (list) =>
  list
    .filter((item) => item.running && item.opens && !item.builtIn && item.id !== ext.id)
    .map((item) => ({ id: `ext:${item.id}`, name: item.name, commands: commandsIn(item.description), open: () => oc.extensions.open(item.id) }));

// Runs a command as if it was typed, without ever saying it. False when nothing knows the word.
function runCommand(text) {
  let known = true;
  const nowhere = {
    get roomSession() {
      known = false;
      return null;
    },
  };
  oc.class("ChatInputWidgetHandler").prototype.processChatMessage.call({}, { text: String(text).trim() }, nowhere);
  return known;
}

ext.parts = { ...ext.parts, clientWindows, commandsIn, extensionWindows, runCommand };
