const ext = oc.extension();

// What a story may hold. Files come from other people, so everything is checked and nothing unknown is let in.
// Room for the biggest story the editor can make.
const MAX = { bytes: 1_000_000, title: 40, name: 20, say: 200, answer: 60, flag: 20, characters: 20, lines: 20, answers: 4, quests: 20, steps: 10, id: 9999 };
const FIGURE = /^[a-z]{2}-\d{1,6}(-\d{1,4}){0,3}(\.[a-z]{2}-\d{1,6}(-\d{1,4}){0,3}){0,15}$/;
const FLAG = /^[a-z0-9 _-]*$/;
const CLASS = /^[\w*.-]{1,80}$/;
const NAME = /^[A-Za-zÀ-ÖØ-öø-ſ0-9 .,'!?_-]+$/;
const STAFF = ["staff", "moderator", "admin", "habbo", "hobba", "sulake", "ambassador", "official", "support", "helpdesk", "security", "system", "hotel", "guardian"];
const PREFIX = /(^|[^a-z0-9])(mod|mods|adm|gm|vip|sys)([^a-z0-9]|$)/i;

// Letters that are read as other letters count as those.
const LOOKS = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "!": "i", l: "i" };
const plain = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[013457!l]/g, (letter) => LOOKS[letter]).replace(/[^a-z]/g, "").replace(/rn/g, "m");
const looksStaff = (name) => PREFIX.test(name.normalize("NFKD").replace(/\p{M}/gu, "")) || STAFF.some((word) => plain(name).includes(plain(word)));

const fail = (what) => {
  throw new Error(what);
};
function checkName(name) {
  const clean = String(name ?? "").trim();
  if (!clean) fail("Give a name first");
  if (clean.length > MAX.name || !NAME.test(clean)) fail("That name can not be used");
  if (looksStaff(clean)) fail("That name looks like staff");
  return clean;
}

const object = (value, keys, what) => {
  if (!value || typeof value != "object" || Array.isArray(value)) fail(`${what} is not right`);
  const extra = Object.keys(value).find((key) => !keys.includes(key));
  if (extra !== undefined) fail(`${what} has something unknown`);
  return value;
};
const text = (value, max, what) => {
  if (typeof value != "string" || value.length > max || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|\$\{|%\w+%/u.test(value)) fail(`${what} is not right`);
  return value;
};
const whole = (value, min, max, what) => (Number.isInteger(value) && value >= min && value <= max ? value : fail(`${what} is not right`));
const list = (value, max, what) => (Array.isArray(value) && value.length <= max ? value : fail(`Too many or no ${what}`));
const flag = (value, what, negated = false) => (FLAG.test(text(value, MAX.flag + 1, what).replace(negated ? /^!/ : "", "")) ? value : fail(`${what} is not right`));
const unique = (items, what) => (new Set(items.map(({ id }) => id)).size === items.length ? items : fail(`Two ${what} have the same number`));
const id = (value) => whole(value, 1, MAX.id, "A number");

const STEP = {
  tile: (step) => ({ x: whole(step.x, 0, 255, "A tile"), y: whole(step.y, 0, 255, "A tile") }),
  talk: (step, people) => ({ who: people.has(step.who) ? step.who : fail("A step talks to nobody") }),
  furni: (step) => ({ furni: CLASS.test(text(step.furni, 80, "A furni")) ? step.furni : fail("A furni is not right"), label: text(step.label, 60, "A furni name") }),
  flag: (step) => ({ flag: flag(step.flag, "A flag") }),
};

// A story made of what is in `data`, or an error that says what is wrong with it.
function checkStory(data) {
  object(data, ["format", "version", "title", "characters", "quests"], "The story");
  if (data.format !== "room-story" || data.version !== 1) fail("This is not a room story");
  const characters = unique(list(data.characters, MAX.characters, "characters").map((each) => {
    object(each, ["id", "name", "figure", "gender", "x", "y", "dir", "lines"], "A character");
    const figure = text(each.figure, 300, "A look");
    return {
      id: id(each.id),
      name: checkName(text(each.name, MAX.name, "A name")),
      figure: FIGURE.test(figure) ? figure : fail("A look is not right"),
      gender: ["M", "F"].includes(each.gender) ? each.gender : fail("A look is not right"),
      x: whole(each.x, 0, 255, "A tile"),
      y: whole(each.y, 0, 255, "A tile"),
      dir: whole(each.dir, 0, 7, "A direction"),
      lines: unique(list(each.lines, MAX.lines, "lines").map((line) => {
        object(line, ["id", "text", "if", "answers"], "A line");
        return {
          id: id(line.id),
          text: text(line.text, MAX.say, "A line"),
          if: flag(line.if, "A flag", true),
          answers: list(line.answers, MAX.answers, "answers").map((answer) => {
            object(answer, ["text", "to", "if", "set", "quest"], "An answer");
            return { text: text(answer.text, MAX.answer, "An answer"), to: whole(answer.to, 0, MAX.id, "An answer"), if: flag(answer.if, "A flag", true), set: flag(answer.set, "A flag"), quest: whole(answer.quest, 0, MAX.id, "An answer") };
          }),
        };
      }), "lines"),
    };
  }), "characters");
  const people = new Set(characters.map((each) => each.id));
  const quests = unique(list(data.quests, MAX.quests, "quests").map((quest) => {
    object(quest, ["id", "name", "gives", "steps"], "A quest");
    return {
      id: id(quest.id),
      name: text(quest.name, MAX.title, "A quest name"),
      gives: flag(quest.gives, "A flag"),
      steps: list(quest.steps, MAX.steps, "steps").map((step) => {
        const read = Object.hasOwn(STEP, step?.type) ? STEP[step.type] : fail("A step is not right");
        const fields = read(step, people);
        object(step, ["type", "text", ...Object.keys(fields)], "A step");
        return { type: step.type, text: text(step.text, MAX.answer, "A step"), ...fields };
      }),
    };
  }), "quests");
  const known = new Set(quests.map((quest) => quest.id));
  for (const each of characters) {
    const lines = new Set(each.lines.map((line) => line.id));
    for (const { to, quest } of each.lines.flatMap((line) => line.answers)) if ((to && !lines.has(to)) || (quest && !known.has(quest))) fail("An answer goes nowhere");
  }
  return { format: "room-story", version: 1, title: text(data.title, MAX.title, "The title"), characters, quests };
}

function readStory(json) {
  if (json.length > MAX.bytes) fail("That file is too big");
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    fail("That file is not a story");
  }
  return checkStory(data);
}

ext.parts = { ...ext.parts, MAX, checkName, checkStory, readStory };
