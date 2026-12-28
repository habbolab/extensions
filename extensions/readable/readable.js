const ext = oc.extension();
const { chatBubbles } = ext.parts;

const options = ext.state({ size: 1, contrast: false, colours: "", still: false }, { persist: "options" });
const usual = () => Object.assign(options, { size: 1, contrast: false, colours: "", still: false });
const count = () => [options.size > 1, options.contrast, options.colours, options.still].filter(Boolean).length;

const bubbles = chatBubbles({
  rank: 2,
  scale: () => options.size,
  // The colours of a line or a name would win over the black.
  words: (item, args, draw) => {
    if (!options.contrast) return draw(args);
    const { text } = item;
    const plain = (words) => String(words).replace(/<\/?font[^>]*>/gi, "");
    item.text = plain(text);
    try {
      draw([plain(args[0]), ...args.slice(1)]);
    } finally {
      item.text = text;
    }
  },
  skin: () => (options.contrast ? { fill: 0xffffff, edge: 0x000000, ink: 0x000000 } : null),
});
let looks = "";
options.watch(() => {
  const next = `${options.size} ${options.contrast}`;
  if (next !== looks) bubbles.redraw();
  looks = next;
});

ext.parts = { ...ext.parts, options, usual, count };
