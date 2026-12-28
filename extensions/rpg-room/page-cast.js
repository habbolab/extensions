const ext = oc.extension();
const { xml, INK, MAX, data, edit, checkName, addCharacter, removeCharacter, addLine, removeLine, addAnswer, npcs, chosen, act, many, clean, cleanFlag, characters, quests, who, fill, typing, where, choose, picking, stopPicking, show, roomId } = ext.parts;
const { about, field, table, action, menu, CARD } = xml;

const ROW = CARD + 8;
const PRESETS = [
  ["hr-831-45.hd-180-2.ch-215-92.lg-280-82.sh-300-64", "M"],
  ["hr-515-33.hd-600-1.ch-635-70.lg-716-66-62.sh-735-68", "F"],
  ["hr-828-61.hd-209-14.ch-255-92.lg-285-64.sh-305-62", "M"],
  ["hr-890-45.hd-629-8.ch-665-92.lg-700-82.sh-725-68", "F"],
  ["hr-100-61.hd-180-1.ch-210-66.lg-270-82.sh-290-91", "M"],
].map(([figure, gender], at) => ({ key: `preset ${at}`, caption: `Look ${at + 1}`, figure, gender }));

// The looks to choose from: a few that are ready, and everybody who is in the room.
const looks = () => [
  ...PRESETS,
  ...(ext.game.room?.users ?? []).filter((user) => user.kind !== "pet" && user.figure).map((user) => ({ key: `user ${user.index}`, caption: `Copy ${user.name}`, figure: user.figure.replace(/\.bds-.*/, ""), gender: user.gender === "F" ? "F" : "M" })),
];
const state = ext.state({ look: PRESETS[0].key });
const lookOf = () => looks().find((each) => each.key === state.look) ?? PRESETS[0];

const rename = (name) => {
  const character = who();
  if (!character) return;
  const next = checkName(name);
  edit(() => (character.name = next));
};

const cast = {
  xml: (w, h) =>
    about(0, 0, w, "person", "avatar") +
    field(0, ROW, w - 236, "cname", "Name") + action(w - 228, ROW, 110, "add_person", "Add", "green", 28) + action(w - 110, ROW, 110, "rename_person", "Rename", "", 28) +
    menu(0, ROW + 34, w, "look") + table(0, ROW + 66, w, h - ROW - 66, "cast"),
  setUp(view) {
    view.table("cast", [
      ["Name", (each) => each.name, 0.5],
      ["Tile", (each) => `${each.x}, ${each.y}`, 0.25],
      ["Lines", (each) => each.lines.length, 0.25],
    ], (each) => each.id, (each) => Object.assign(chosen, { who: each.id, line: 0 }));
    view.menu("look", () => [...looks().map((each) => [each.key, each.caption]), ["own", "Own look"]], {
      get: () => looks().find((each) => each.figure === who()?.figure)?.key ?? (who() ? "own" : state.look),
      set: (key) => {
        if (key === "own") return;
        state.look = key;
        const character = who();
        const { figure, gender } = lookOf();
        if (character) edit(() => Object.assign(character, { figure, gender }));
      },
    });
    view.typed("cname");
    view.find("cname").maxChars = MAX.name;
    view.onClick("add_person", act(() => {
      const me = where();
      if (!me) throw new Error("Go into a room first");
      const { figure, gender } = lookOf();
      chosen.who = addCharacter(view.valueOf("cname"), { figure, gender }, { x: Math.round(me.x), y: Math.round(me.y), dir: me.dir ?? 2 });
      show();
    }));
    view.onClick("rename_person", act(() => rename(view.valueOf("cname"))));
  },
  draw(view) {
    const character = who();
    view.tables.cast.show([...characters()], character);
    fill(view, "cname", `${roomId()} ${character?.id}`, character?.name ?? "");
    view.show("rename_person", Boolean(character));
    view.card("person", !character ? { title: "No characters yet" } : {
      figure: character.figure,
      title: character.name,
      from: "Story character",
      status: picking() || `Tile ${character.x}, ${character.y}`,
      tone: picking() ? INK.green : INK.grey,
      counts: many(character.lines.length, "line"),
      buttons: picking() ? [["Stop", stopPicking]] : [
        ["Move", act(() => {
          show();
          choose("tile", ({ x, y }) => {
            if (!npcs.standing(roomId(), x, y)) throw new Error("Nobody can stand there");
            edit(() => Object.assign(character, { x, y }));
          });
        })],
        ["Turn", () => edit(() => (character.dir = (character.dir + 1) % 8))],
        ["Delete", act(async () => {
          const room = roomId();
          if ((await ext.ui.confirm(`Delete ${character.name} and all they say?`, { yes: "Delete" })) && room === roomId()) removeCharacter(character.id);
        })],
      ],
    });
  },
};

const lineOf = () => who()?.lines.find((line) => line.id === chosen.line) ?? who()?.lines[0];
const lineNumber = (character, id) => character.lines.findIndex((line) => line.id === id) + 1;

const lines = {
  xml: (w, h) =>
    about(0, 0, w, "spoken", "avatar") + menu(0, ROW, w, "who") + table(0, ROW + 30, w, h - ROW - 92, "lines") +
    field(0, h - 56, w, "line_text", "What they say") + field(0, h - 26, w, "line_if", "Only with flag"),
  setUp(view) {
    view.menu("who", () => (characters().length ? characters().map((each) => [each.id, each.name]) : [[0, "No characters yet"]]), {
      get: () => who()?.id ?? 0,
      set: (id) => Object.assign(chosen, { who: id, line: 0 }),
    });
    view.table("lines", [
      ["Nr", (line) => lineNumber(who(), line.id), 0.07],
      ["Says", (line) => line.text, 0.6],
      ["Only if", (line) => line.if, 0.19],
      ["Answers", (line) => line.answers.length, 0.14],
    ], (line) => line.id, (line) => (chosen.line = line.id));
    typing(view, "line_text", lineOf, (line, words) => edit(() => (line.text = clean(words, MAX.say))));
    typing(view, "line_if", lineOf, (line, words) => edit(() => (line.if = cleanFlag(words, true))));
    view.find("line_text").maxChars = MAX.say;
    view.find("line_if").maxChars = MAX.flag + 1;
  },
  draw(view) {
    const character = who();
    const line = lineOf();
    view.tables.lines.show([...(character?.lines ?? [])], line);
    const key = `${roomId()} ${character?.id} ${line?.id}`;
    fill(view, "line_text", key, line?.text ?? "");
    fill(view, "line_if", key, line?.if ?? "");
    view.card("spoken", !character ? { title: "No characters yet", buttons: [["Add one", () => view.go("cast")]] } : {
      figure: character.figure,
      title: character.name,
      from: line ? `Line ${lineNumber(character, line.id)} of ${character.lines.length}` : "No lines",
      status: line ? (line.if ? `Only with ${line.if}` : "") : "",
      tone: INK.grey,
      buttons: [
        line && ["Answers", () => {
          Object.assign(chosen, { line: line.id, answer: 0 });
          view.go("answers");
        }],
        ["Add line", act(() => (chosen.line = addLine(character)))],
        line && ["Delete", () => removeLine(character, line.id)],
      ].filter(Boolean),
    });
  },
};

const answerOf = () => lineOf()?.answers[chosen.answer] ?? lineOf()?.answers[0];
const answers = {
  xml: (w, h) => {
    const half = Math.floor((w - 8) / 2);
    return about(0, 0, w, "replies", "none") + table(0, ROW, w, h - ROW - 98, "answers") + field(0, h - 90, w, "answer_text", "Answer") +
      menu(0, h - 60, half, "goes") + menu(half + 8, h - 60, w - half - 8, "starts") +
      field(0, h - 28, half, "answer_if", "Only with flag") + field(half + 8, h - 28, w - half - 8, "answer_set", "Gives flag");
  },
  setUp(view) {
    const linked = (key) => ({
      get: () => answerOf()?.[key] ?? 0,
      set: (value) => {
        const answer = answerOf();
        if (answer) edit(() => (answer[key] = value));
      },
    });
    view.table("answers", [
      ["Answer", (row) => row.answer.text, 0.55],
      ["Then", (row) => (row.answer.to ? `Line ${lineNumber(who(), row.answer.to)}` : "Ends"), 0.15],
      ["Starts", (row) => quests().find((each) => each.id === row.answer.quest)?.name ?? "", 0.3],
    ], (row) => row.at, (row) => (chosen.answer = row.at));
    view.menu("goes", () => [[0, "Then it ends"], ...(who()?.lines ?? []).map((line, at) => [line.id, ext.parts.cut(`Then line ${at + 1}: ${line.text}`, view.w / 2 - 44)])], linked("to"));
    view.menu("starts", () => [[0, "Starts no quest"], ...quests().map((each) => [each.id, ext.parts.cut(`Starts ${each.name}`, view.w / 2 - 44)])], linked("quest"));
    typing(view, "answer_text", answerOf, (answer, words) => edit(() => (answer.text = clean(words, MAX.answer))));
    typing(view, "answer_if", answerOf, (answer, words) => edit(() => (answer.if = cleanFlag(words, true))));
    typing(view, "answer_set", answerOf, (answer, words) => edit(() => (answer.set = cleanFlag(words))));
    view.find("answer_text").maxChars = MAX.answer;
    view.find("answer_if").maxChars = MAX.flag + 1;
    view.find("answer_set").maxChars = MAX.flag;
  },
  draw(view) {
    const line = lineOf();
    const answer = answerOf();
    const at = line?.answers.indexOf(answer) ?? -1;
    const rows = (line?.answers ?? []).map((each, index) => ({ at: index, answer: each }));
    view.tables.answers.show(rows, rows[at]);
    const key = `${roomId()} ${who()?.id} ${line?.id} ${at} ${line?.answers.length}`;
    fill(view, "answer_text", key, answer?.text ?? "");
    fill(view, "answer_if", key, answer?.if ?? "");
    fill(view, "answer_set", key, answer?.set ?? "");
    view.card("replies", {
      title: line ? `${who().name}, line ${lineNumber(who(), line.id)}` : "No line picked",
      from: line?.text ?? "",
      status: line ? many(line.answers.length, "answer") : "",
      tone: INK.grey,
      buttons: [
        ["Back", () => view.go("lines")],
        line && line.answers.length < MAX.answers && ["Add answer", act(() => (chosen.answer = addAnswer(line)))],
        answer && ["Delete", () => {
          chosen.answer = 0;
          edit(() => line.answers.splice(at, 1));
        }],
      ].filter(Boolean),
    });
  },
};

ext.parts = { ...ext.parts, castPages: { cast, lines, answers } };
