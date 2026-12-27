const COLUMNS = 62;
const ROWS = 20;
const TALL = 5;
const MOST = 500;

// A row of a letter is a digit, or two for wide ones: the bits are its pixels.
const FONT = {
  A: "3 25755", B: "3 65656", C: "3 34443", D: "3 65556", E: "3 74647", F: "3 74644", G: "3 34553", H: "3 55755", I: "1 11111", J: "3 11152",
  K: "3 55655", L: "3 44447", M: "5 17 27 21 17 17", N: "4 9 13 11 9 9", O: "3 75557", P: "3 65644", Q: "4 6 9 9 10 5", R: "3 65655", S: "3 34216", T: "3 72222",
  U: "3 55557", V: "3 55552", W: "5 17 17 21 27 17", X: "3 55255", Y: "3 55222", Z: "3 71247",
  0: "3 25552", 1: "2 13111", 2: "3 61247", 3: "3 61216", 4: "3 55711", 5: "3 74616", 6: "3 34652", 7: "3 71122", 8: "3 25252", 9: "3 25316",
  ".": "1 00001", ",": "2 00012", ":": "1 01010", ";": "2 01012", "!": "1 11101", "?": "3 61202", "-": "3 00700", "+": "3 02720", "=": "3 07070", _: "3 00007",
  "/": "3 11244", "(": "2 12221", ")": "2 21112", "'": "1 11000", '"': "3 55000", "#": "5 10 31 10 31 10", "*": "3 05250", "%": "3 51245", "&": "4 4 10 4 10 5", "<": "3 01210", ">": "3 04240",
  "\u2665": "5 10 31 31 14 4", "@": "4 6 9 11 8 6", "\u20ac": "4 7 14 8 14 7",
};
const SPACE = 2;
const glyph = (letter) => {
  const [wide, ...rows] = FONT[letter].split(" ");
  return { wide: Number(wide), rows: (rows.length === 1 ? [...rows[0]] : rows).map(Number) };
};
const plain = (text) => String(text ?? "").replaceAll("\u00df", "ss").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();

// The pixels of a text as [x, y]. A | starts a new line.
function textCells(text) {
  const cells = [];
  plain(text).split("|").forEach((line, at) => {
    let x = 0;
    for (const letter of line) {
      if (!FONT[letter]) {
        x += SPACE;
        continue;
      }
      const { wide, rows } = glyph(letter);
      rows.forEach((bits, y) => {
        for (let bit = 0; bit < wide; bit++) if (bits & (1 << (wide - 1 - bit))) cells.push([x + bit, at * (TALL + 1) + y]);
      });
      x += wide + 1;
    }
  });
  return cells;
}

// A picture as black and white: dark pixels are the ones to fill. Pixels are r, g, b, a in a row.
function pictureCells(pixels, width, threshold, invert = false) {
  const cells = [];
  for (let at = 0; at * 4 < pixels.length; at++) {
    const [r, g, b, a] = pixels.slice(at * 4, at * 4 + 4);
    const light = ((0.299 * r + 0.587 * g + 0.114 * b) * a) / 255 + (255 - a);
    if (light < (threshold * 255) / 100 !== invert) cells.push([at % width, Math.floor(at / width)]);
  }
  return cells;
}
const fit = (width, height) => {
  const scale = Math.min(COLUMNS / width, ROWS / height, 1);
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
};
const sizeOf = (cells) => (cells.length ? [Math.max(...cells.map(([x]) => x)) + 1, Math.max(...cells.map(([, y]) => y)) + 1] : [0, 0]);

Object.assign(oc.extension().parts, { COLUMNS, ROWS, MOST, textCells, pictureCells, fitPicture: fit, sizeOf });
