const ext = oc.extension();

const OFF = [
  "through", "still", "users", "pets", "bots",
  "typing", "mail", "respect", "handItems", "gifts", "wiredChat", "petChat", "botChat", "drop",
  "arrows", "letters", "turn",
  "furni", "behind", "profiles",
];
const options = ext.state(Object.fromEntries(OFF.map((key) => [key, false])), { persist: true });

const USER = 100;
const FLOOR = 10;
const WALL = 20;
const engine = () => ext.game.engine;
const dataOf = (index) => ext.game.session?.userDataManager?.getUserDataByIndex(index) ?? null;
const isMe = (data) => data.type === 1 && data.webID === engine()?.sessionDataManager?.userId;

ext.parts = { ...ext.parts, options, USER, FLOOR, WALL, engine, dataOf, isMe };
