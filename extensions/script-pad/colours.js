const ext = oc.extension();
const KEYWORDS = new Set("async await break case catch class const continue default delete do else extends false finally for function if in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield".split(" "));
// After these a slash starts a regular expression instead of dividing.
const BEFORE = new Set("await case delete do else in instanceof of return throw typeof void yield".split(" "));
const RULES = [
  ["space", /\s+/y],
  ["comment", /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y],
  ["string", /"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/y],
  ["number", /(?:0[xob][\da-f_]+|\d[\d_]*(?:\.[\d_]+)?(?:e[+-]?\d+)?)n?|\.\d+/iy],
  ["word", /[\p{L}_$][\p{L}\p{N}_$]*/uy],
];
const REGEX = /\/(?![*/])(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y;
const COLOURS = { comment: "#999999", string: "#3f9b4c", number: "#c27c0e", keyword: "#377998" };

const match = (rule, code, at) => {
  rule.lastIndex = at;
  return rule.exec(code)?.[0] ?? "";
};
// Where a template string ends, with other strings and templates inside its ${ }.
const templateEnd = (code, from) => {
  let at = from + 1;
  while (at < code.length) {
    if (code[at] === "\\") at += 2;
    else if (code[at] === "`") return at + 1;
    else if (code[at] === "$" && code[at + 1] === "{") {
      let depth = 1;
      at += 2;
      while (at < code.length && depth) {
        if (code[at] === "`") at = templateEnd(code, at);
        else {
          const skipped = match(RULES[2][1], code, at) || match(RULES[1][1], code, at);
          if (!skipped) depth += code[at] === "{" ? 1 : code[at] === "}" ? -1 : 0;
          at += skipped.length || 1;
        }
      }
    } else at++;
  }
  return code.length;
};
// The code in pieces, [kind, text]. Put together they are the code again.
const pieces = (code) => {
  const found = [];
  let before = "";
  for (let at = 0; at < code.length;) {
    let [kind, text] = ["", ""];
    if (code[at] === "`") [kind, text] = ["string", code.slice(at, templateEnd(code, at))];
    for (const [name, rule] of RULES) {
      if (text) break;
      [kind, text] = [name, match(rule, code, at)];
    }
    if (!text && code[at] === "/" && (!before || BEFORE.has(before) || /[^\p{L}\p{N}_$)\]}"'`]$/u.test(before))) [kind, text] = ["string", match(REGEX, code, at)];
    if (!text) [kind, text] = ["mark", code[at]];
    if (kind === "word") kind = KEYWORDS.has(text) && (before !== "." || code.startsWith("...", at - 3)) ? "keyword" : "mark";
    if (kind !== "space" && kind !== "comment") before = text;
    if (found.at(-1)?.[0] === kind) found.at(-1)[1] += text;
    else found.push([kind, text]);
    at += text.length;
  }
  return found;
};

const drawn = { code: null, picture: "", paper: null };
// The first lines of a script as a small picture, for its card.
const pictureOf = (code) => {
  if (drawn.code === code) return drawn.picture;
  const paper = (drawn.paper ??= document.createElement("canvas"));
  Object.assign(paper, { width: 130, height: 106 });
  const pen = paper.getContext("2d");
  pen.fillStyle = "#ffffff";
  pen.fillRect(14, 8, 102, 90);
  let [x, y] = [0, 0];
  for (const [kind, text] of pieces(code.slice(0, 3000))) {
    pen.fillStyle = COLOURS[kind] ?? "#b4b4ae";
    for (const part of text.split(/(\n|[^\S\n]+)/)) {
      if (part === "\n") [x, y] = [0, y + 5];
      else {
        if (part.trim() && x < 90 && y < 80) pen.fillRect(20 + x, 14 + y, Math.min(part.length * 2, 90 - x), 2);
        x += part.length * 2;
      }
    }
  }
  return Object.assign(drawn, { code, picture: paper.toDataURL() }).picture;
};

ext.parts = { ...ext.parts, pieces, pictureOf, COLOURS };
