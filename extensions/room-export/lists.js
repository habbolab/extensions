const ext = oc.extension();
const { roomId, roomName, onVisit } = ext.parts;

const HIGHSCORE = 6;
const TYPES = ["Per team", "Most wins", "Classic", "Fastest time", "Longest time"];
const PERIODS = ["All time", "Daily", "Weekly", "Monthly"];
const TIMED = 3;
const KINDS = { user: "User", pet: "Pet", bot: "Bot" };

const pad = (number) => String(number).padStart(2, "0");
const clock = (seconds) => (seconds >= 3600 ? [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60] : [Math.floor(seconds / 60), seconds % 60]).map(pad).join(":");
const at = (value) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : "");

// Boards made with wired come in parts, for the variable the client looks at.
const boards = ext.state({ wired: [] });
const partsOf = new Map();
ext.packets.intercept("in", "VariableLeaderboardSnapshot", ({ values }) => {
  boards.wired = (values.descriptors ?? []).map(({ overlayInstanceId, title, choices, defaultVariableId }) => ({ id: overlayInstanceId, title, choices: choices.map(({ variableId, displayName }) => [variableId, displayName]), variable: defaultVariableId }));
});
ext.packets.intercept("in", "VariableLeaderboardChunkUpdate", ({ values }) => {
  const { overlayInstanceId: id, selectedVariableId: variable, chunkIndex, totalCount, rows } = values;
  const key = `${id} ${variable}`;
  const known = partsOf.get(key) ?? { parts: new Map() };
  known.parts.set(chunkIndex, rows.map((row) => ({ place: row.rank, names: [row.username], score: row.rawValue, more: [row.levelAvailable && `Level ${row.level}`, row.textConnectionAvailable && row.textConnection].filter(Boolean).join(", ") })));
  partsOf.set(key, Object.assign(known, { total: totalCount }));
  boards.wired = boards.wired.map((board) => (board.id === id ? { ...board, variable } : board));
});
onVisit((named) => {
  if (named) return;
  partsOf.clear();
  boards.wired = [];
});

const objects = () => ext.game.engine?.getRoomObjects?.(roomId(), 10) ?? [];
const furniBoards = () =>
  objects().filter((object) => object.getModel()?.getNumber("furniture_data_format") === HIGHSCORE).map((object) => {
    const model = object.getModel();
    const number = (name) => model.getNumber(`furniture_highscore_${name}`);
    const item = ext.game.room.item(object.getId());
    const type = number("score_type");
    const rows = Array.from({ length: number("data_entry_count") || 0 }, (_, row) => ({ score: number(`data_entry_base_score_${row}`), names: model.getStringArray(`furniture_highscore_data_entry_base_users_${row}`) ?? [] }));
    return {
      key: `furni ${item.id}`, name: item.name || item.className, item, at: `${item.x}, ${item.y}`,
      kind: [TYPES[type], PERIODS[number("clear_type")]].filter(Boolean).join(", "),
      total: rows.length,
      rows: rows.map(({ score, names }, row) => ({ place: row + 1, names, score, shown: type >= TIMED ? clock(score) : String(score), more: "" })),
    };
  });
const wiredBoards = () =>
  boards.wired.map(({ id, title, choices, variable }) => {
    const known = partsOf.get(`${id} ${variable}`);
    const rows = [...(known?.parts.entries() ?? [])].sort(([a], [b]) => a - b).flatMap(([, part]) => part);
    return { key: `wired ${id}`, name: title || "Leaderboard", kind: choices.find(([id]) => id === variable)?.[1] ?? "", at: "", total: known?.total ?? 0, rows: rows.map((row) => ({ ...row, shown: row.score })) };
  });
const scoreBoards = () => (roomId() ? [...furniBoards(), ...wiredBoards()] : []);

const cell = (value) => {
  if (typeof value == "number") return String(value);
  const text = String(value ?? "");
  // A spreadsheet runs a cell that starts like this.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};
const csv = (head, rows) => [head, ...rows].map((row) => row.map(cell).join(",")).join("\n");
const CSV = {
  furni: (rows) => csv(["name", "class", "id", "where", "x", "y", "z", "direction", "state", "owner", "owner id"], rows.map((item) => [item.name, item.className, item.id, item.wall ? "wall" : "floor", at(item.x), at(item.y), at(item.z), item.dir, item.state, item.owner, item.ownerId])),
  users: (rows) => csv(["name", "kind", "id", "motto", "group", "figure", "gender", "x", "y", "z"], rows.map((user) => [user.name, user.kind, user.id, user.motto, user.group, user.figure, user.gender, at(user.x), at(user.y), at(user.z)])),
  scores: (rows, board) => csv(["board", "kind", "place", "names", "score", "details"], rows.map((row) => [board.name, board.kind, row.place, row.names.join(", "), row.score, row.more])),
};
const json = () => {
  const { room } = ext.game;
  if (!room) return "null";
  const scores = scoreBoards().map(({ name, kind, item, total, rows }) => ({ name, kind, furni: item?.id ?? null, total, entries: rows.map(({ place, names, score, more }) => ({ place, names, score, ...(more && { details: more }) })) }));
  return JSON.stringify({ room: room.id, name: roomName(), furni: room.furni, wallItems: room.wallItems, users: room.users, scores }, null, 1);
};

ext.parts = { ...ext.parts, KINDS, boards, scoreBoards, CSV, json, whereOf: at };
