const ext = oc.extension();
const state = ext.state({ on: true, blocked: 0, known: false }, { persist: true, keys: ["on", "blocked"] });
const friends = new Set();

ext.packets.intercept("in", "FriendListFragment", (message) => {
  for (const friend of message.values.friendFragment ?? []) friends.add(friend.id);
  if (message.values.fragmentNo >= message.values.totalFragments - 1) state.known = true;
});
ext.packets.intercept("in", "FriendListUpdate", (message) => {
  for (const id of message.values.removedFriendIds ?? []) friends.delete(id);
  for (const friend of message.values.addedFriends ?? []) friends.add(friend.id);
});
ext.on("disconnect", () => {
  friends.clear();
  state.known = false;
});

ext.packets.intercept("in", "TradingOpen", (message) => {
  const me = ext.game.me?.id;
  const starter = message.values?.userID;
  if (!state.on || !state.known || !me || starter == null || starter === me || friends.has(starter)) return;
  message.block();
  ext.packets.send("CloseTrading");
  state.blocked++;
  const name = ext.game.room?.users.find((user) => user.id === starter)?.name ?? `user ${starter}`;
  ext.ui.toast(`Trade from ${name} refused: not a friend.`);
});

const win = ext.ui.layout("layouts/trade_blocker.xml", { command: ":tradeblock", menu: true, center: true });
const show = win.open.bind(win);
const refresh = () => win.text("status", state.known ? `${state.blocked} trade${state.blocked === 1 ? "" : "s"} refused so far.` : "Works from your next login.");
win.open = () => (show(), refresh(), win);
win.bind("on", state.ref("on"));
ext.own(state.watch(refresh));
win.click("on_label", () => win.checked("on", !win.checked("on")));
