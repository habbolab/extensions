const ext = oc.extension();
const { options, engine, dataOf, isHidden } = ext.parts;

const RESPECT = [3, 4, 6];
const HAND_ITEM = 5;
const BUBBLES = { 2: "petChat", 3: "botChat", 4: "botChat" };
const isWired = (style) => style === 34 || (style >= 130 && style <= 133) || (style >= 200 && style <= 253);
const isQuiet = ({ chatType, style, userId }) => {
  if (RESPECT.includes(chatType) && options.respect) return true;
  if (chatType === HAND_ITEM && options.handItems) return true;
  if (isWired(style)) return options.wiredChat;
  const data = dataOf(userId);
  return Boolean(data) && (options[BUBBLES[data.type]] || isHidden(data));
};
ext.wrap("HabboFreeFlowChat", "insertChat", function (next, item) {
  if (!isQuiet(item)) return next(item);
});

ext.packets.intercept("out", ["StartTyping", "CancelTyping"], (message) => options.typing && message.block());

ext.wrap("SingularNotificationController", "addItem", function (next, content, style, ...rest) {
  return style === "respect" && options.respect ? 0 : next(content, style, ...rest);
});
ext.wrap("SingularNotificationController", "showClubGiftNotification", function (next, count) {
  if (!options.gifts) return next(count);
});

const countMail = () => engine()?.toolbar?.onMiniMailUpdate?.();
ext.wrap("HabboMessenger", "getOnlineIndicatorPreference", function (next) {
  return options.mail ? 0 : next();
});
options.watch((key) => key === "mail" && countMail());
ext.game.on("roomEnter", countMail);
ext.own(() => queueMicrotask(countMail));

ext.packets.intercept("in", "HandItemReceived", () => {
  if (options.drop) ext.setTimeout(() => ext.packets.send("DropCarryItem"), 100);
});
