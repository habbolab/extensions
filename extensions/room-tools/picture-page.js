const ext = oc.extension();
const { store, isMember, picture: made } = ext.parts;
const { action, field, well, background, picture } = ext.ui.xml;

const PAPER = [130, 106];
const WAYS = [["flat", "On the floor"], ["left", "Standing, faces left"], ["right", "Standing, faces right"]];
const shape = ext.state({ way: "flat", block: "bc_block_1_recolorable" }, { persist: true });
let source = null;
let drawn = { key: "" };

// The page that makes a section from a picture. The window gives it what its other pages use too.
ext.parts.picturePage = ({ W, H, CARD, GREEN, AMBER, about, small, menu, Menu, find, fill, valueOf, onClick, onChange, reveal, drawCard, pictured, doing, count, render, open, close, done }) => {
  const top = 32 + CARD + 8;
  const [x2, x3] = [84, Math.round((W - 100) * 0.42) + 92];
  const paper = [W - 10, H - top - 86];
  const layout = action(0, 0, 90, "picture_back", "Back") + ext.ui.xml.container(0, 32, W, CARD, "", about("picture")) +
    small(2, top, "Tiles wide") + field(0, top + 18, 76, "wide") + small(x2 + 2, top, "How") + menu(x2, top + 18, x3 - x2 - 8, "way") + small(x3 + 2, top, "Block") + menu(x3, top + 18, W - x3, "block") +
    field(0, top + 50, W, "picture_name", "Name") + well(0, top + 80, W, H - top - 80, "picture_well", background(5, 5, ...paper, "ffffffff", "", picture(0, 0, ...paper, "mosaic_picture")));
  let menus = [];

  const pick = () => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/png,image/jpeg" });
    input.addEventListener("change", () => input.files[0] && doing("opening a picture", use)(input.files[0]));
    input.click();
  };
  async function use(file) {
    const image = await made.readImage(file);
    source = { image, widest: made.widest(image), at: Date.now() };
    open();
    fill("wide", String(Math.min(source.widest, 24)));
    fill("picture_name", file.name.replace(/\.\w+$/, "").slice(0, 60));
    reveal("picture_name_hint", false);
  }
  const tilesNow = () => {
    const wide = Number(valueOf("wide"));
    if (!source || !Number.isInteger(wide) || wide < 1 || wide > source.widest) return null;
    const key = [source.at, wide, shape.block].join(" ");
    if (drawn.key === key) return drawn;
    const tiles = made.mosaic(made.shrink(source.image, wide, made.heightFor(wide, source.image)), made.paletteOf(shape.block));
    const colors = tiles.flat().filter((color) => color !== null);
    return (drawn = { key, tiles, blocks: colors.length, colors: new Set(colors).size, small: made.preview(tiles, ...PAPER), large: made.preview(tiles, ...paper) });
  };
  const save = doing("saving a section", async () => {
    const { tiles, blocks, small: image } = tilesNow() ?? {};
    if (!blocks) throw new Error("There is nothing in this picture");
    const record = { ...made.sectionOf(tiles, { ...shape, title: valueOf("picture_name").trim() || "Picture" }), picture: image };
    await store.put("records", record);
    done(record.id);
  });

  return {
    layout,
    pick,
    setUp() {
      const blocks = made.blocks();
      if (!blocks.includes(shape.block) && blocks.length) shape.block = blocks[0];
      menus = [new Menu("way", WAYS, shape), new Menu("block", blocks.map((name) => [name, made.blockTitle(name)]), shape)];
      onClick("picture_back", close);
      onChange("wide", render);
      onChange("picture_name", () => {
        reveal("picture_name_hint", !valueOf("picture_name"));
        render();
      });
    },
    draw() {
      menus.forEach((menu) => menu.show());
      const now = tilesNow();
      const [wide, high] = now ? [now.tiles[0].length, now.tiles.length] : [0, 0];
      pictured("mosaic", now?.large);
      drawCard("picture", {
        source: now?.small, title: valueOf("picture_name") || "Picture",
        from: now ? `${wide} x ${high} ${shape.way === "flat" ? "tiles" : "blocks"}` : "",
        status: !now ? `From 1 to ${source?.widest ?? 1} tiles wide` : isMember() ? `${count(now.blocks)} blocks` : "Only for Builders Club members", tone: now && isMember() ? GREEN : AMBER,
        counts: now ? `${count(now.colors)} colours` : "",
        buttons: [now?.blocks && ["Save", save], ["Other picture", pick]].filter(Boolean),
      });
    },
    shape,
  };
};
