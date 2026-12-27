const ext = oc.extension();

const GROUPS = {
  rooms: "Rooms",
  chat: "Chat",
  people: "People",
  friends: "Friends",
  furni: "Furni",
  trade: "Trades",
  chests: "Wired chests",
  money: "Money",
  hotel: "Hotel",
};

const TYPES = {
  enter: ["rooms", "Entered"],
  exit: ["rooms", "Left"],
  renamed: ["rooms", "Room renamed"],
  refused: ["rooms", "Refused"],
  kick: ["rooms", "Kicked"],
  rights: ["rooms", "Rights"],
  doorbell: ["rooms", "Doorbell"],
  poll: ["rooms", "Poll"],

  chat: ["chat", "Said"],
  shout: ["chat", "Shouted"],
  whisper: ["chat", "Whispered"],

  here: ["people", "Was here"],
  join: ["people", "Came in"],
  leave: ["people", "Went out"],
  look: ["people", "New look"],
  motto: ["people", "New motto"],
  name: ["people", "New name"],
  respect: ["people", "Respect"],
  dance: ["people", "Dance"],
  action: ["people", "Action"],
  carry: ["people", "Hand item"],
  effect: ["people", "Effect"],
  idle: ["people", "Idle"],

  message: ["friends", "Message"],
  invite: ["friends", "Invite"],
  online: ["friends", "Online"],
  offline: ["friends", "Offline"],
  friend: ["friends", "New friend"],
  unfriend: ["friends", "Friend gone"],
  request: ["friends", "Request"],

  place: ["furni", "Placed"],
  move: ["furni", "Moved"],
  pickup: ["furni", "Picked up"],
  dice: ["furni", "Dice"],

  trade: ["trade", "Trading"],
  traded: ["trade", "Traded"],
  untraded: ["trade", "Trade stopped"],

  chestin: ["chests", "Into a chest"],
  chestout: ["chests", "From a chest"],
  chest: ["chests", "Chest"],

  balance: ["money", "Balance"],
  buy: ["money", "Bought"],
  market: ["money", "Marketplace"],
  item: ["money", "Received"],
  badge: ["money", "Badge"],
  achievement: ["money", "Achievement"],

  alert: ["hotel", "Alert"],
  mute: ["hotel", "Muted"],
  connect: ["hotel", "Connected"],
  disconnect: ["hotel", "Disconnected"],
};

// These come by the hundreds in a busy room.
const QUIET = ["move", "idle", "effect"];

const POINTS = { 0: "duckets", 5: "diamonds", 1001: "emeralds" };

ext.parts = {
  GROUPS,
  TYPES,
  QUIET,
  groupOf: (type) => TYPES[type]?.[0] ?? "hotel",
  labelOf: (type) => TYPES[type]?.[1] ?? type,
  pointsOf: (type) => POINTS[type] ?? `points ${type}`,
};
