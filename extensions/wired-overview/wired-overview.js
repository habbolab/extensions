const ext = oc.extension();
const { xml, INK, cut, View, KINDS, options, changes, room, work, stop, stacks, stackAt, canChange, sortStack, sortAll, moveBox, many, boxes, shortName, summary, read, silent, readAll, variablesOf, furniOf, textOf, waitOf, holds, find, asText, pictureOf, Stopped, titleOf, roomName, whole } = ext.parts;

const LIST = xml.CARD + 40;
const HALF = 206;
const state = ext.state({ find: "", kind: "", stack: "", box: 0, order: "", wrong: "" });
const kinds = [["", "All kinds"], ...Object.entries(KINDS).map(([kind, [, more]]) => [kind, more])];

// Every button that does something: what went wrong is told.
const doing = (what, task) => async () => {
  try {
    await task();
  } catch (error) {
    if (error instanceof Stopped) return;
    ext.ui.toast(String(error?.message ?? error));
    if (!(error instanceof Error)) ext.fail(error, what);
  }
};
const engine = () => ext.game.engine;
const show = (id) => engine()?.selectRoomObject?.(ext.game.room?.id, id, 10);
const walk = ({ x, y }) => ext.game.walk(x, y);
const height = (z) => (z / 100).toFixed(2);
const place = ({ x, y }) => `${x}, ${y}`;

const shown = () => find(state.find, state.kind);
const chosen = () => {
  const list = shown();
  return list.find(({ key }) => key === state.stack) ?? list[0] ?? null;
};
const opened = () => stackAt(state.stack);
const boxOf = (stack) => stack.boxes.find(({ id }) => id === state.box) ?? stack.boxes.at(-1);
const openStack = (stack) => {
  Object.assign(state, { stack: stack.key, box: stack.found[0].id });
  view.go("stack");
};
const missing = (list) => list.flatMap(({ boxes }) => boxes).map(({ id }) => id).filter((id) => !read.has(id));
const wrong = () => {
  const failed = new Map(work.busy ? [] : work.problems.map(({ what, why }) => [what, why]));
  return stacks().filter(({ steps, why }) => steps.length || why).map((stack) => ({ ...stack, why: failed.get(stack.key) ?? stack.why }));
};

const copy = doing("copying the list", async () => {
  await navigator.clipboard.writeText(asText(shown()));
  ext.ui.toast("Copied");
});
const readShown = doing("reading the wired", () => (work.busy ? stop() : readAll(missing(shown()))));
const readStack = doing("reading a stack", () => (work.busy ? stop() : readAll(opened().boxes.map(({ id }) => id))));
const readOne = (id) => doing("reading a box", () => readAll([id]));
const sortOne = (key) => doing("sorting a stack", () => sortStack(key));
const move = (by) => doing("moving a box", () => {
  const stack = opened();
  if (stack && !work.busy) return moveBox(stack.key, boxOf(stack).id, by);
});
const reorder = (by) => () => {
  const order = [...options.order];
  const at = order.indexOf(state.order || order[0]);
  if (!order[at + by]) return;
  [order[at], order[at + by]] = [order[at + by], order[at]];
  Object.assign(state, { order: order[at + by] });
  options.order = order;
};

const row = (y, w, buttons) => {
  const each = Math.floor((w - 8 * (buttons.length - 1)) / buttons.length);
  return buttons.map(([name, caption], at) => xml.action(at * (each + 8), y, each, name, caption, "", 26)).join("");
};
const pages = {
  stacks: {
    xml: (w, h) =>
      xml.about(0, 0, w, "stacks") +
      xml.field(0, xml.CARD + 8, w - 292, "find", "Search") + xml.menu(w - 284, xml.CARD + 8, 122, "kind") + xml.action(w - 154, xml.CARD + 7, 82, "read_all", "Read all", "", 26) + xml.action(w - 64, xml.CARD + 7, 64, "copy", "Copy", "", 26) +
      xml.table(0, LIST, w, h - LIST, "list"),
    setUp(view) {
      view.table("list", [["Tile", place, 0.14], ["Boxes", ({ boxes }) => boxes.length, 0.13], ["In the stack", (stack) => summary(stack), 0.73]], ({ key }) => key, ({ key }) => (state.stack = key));
      view.menu("kind", kinds, state.ref("kind"));
      view.fill("find", state.find);
      view.typed("find", (words) => (state.find = words));
      view.show("find_hint", !state.find);
      view.onClick("read_all", readShown);
      view.onClick("copy", copy);
    },
    draw(view) {
      const list = shown();
      const stack = chosen();
      view.tables.list.show(list, stack);
      view.write("read_all", work.busy ? "Stop" : "Read all");
      view.show("read_all", work.busy || missing(list).length > 0);
      view.show("copy", Boolean(stack));
      if (!stack) return view.card("stacks", { title: !ext.game.room ? "Not in a room" : stacks().length ? "Nothing found" : "No wired here" });
      const names = Object.keys(KINDS);
      view.card("stacks", {
        picture: pictureOf(stack, 0, () => view.render()),
        title: `Tile ${place(stack)}`,
        from: boxes(stack.boxes.length),
        status: stack.why || (stack.steps.length ? "Not in order" : "In order"),
        tone: stack.why || stack.steps.length ? INK.amber : INK.green,
        counts: summary(stack, names.slice(0, 3)) || summary(stack, names.slice(3)),
        line: summary(stack, names.slice(0, 3)) && summary(stack, names.slice(3)),
        buttons: [["Boxes", () => openStack(stack)], ["Show", () => show(stack.found[0].id)], ["Walk there", () => walk(stack)]],
      });
    },
  },
  stack: {
    xml: (w, h) =>
      xml.about(0, 0, w, "box") +
      row(xml.CARD + 7, w, [["back", "Back"], ["up", "Up"], ["down", "Down"], ["sort", "Sort"], ["read_stack", "Read all"], ["walk", "Walk"]]) +
      xml.table(0, LIST, w, h - LIST, "boxes"),
    setUp(view) {
      // A row of the table stays where it is while its key does, so the key says where that is.
      view.table("boxes", [["Height", ({ z }) => height(z), 0.13], ["Kind", ({ kind }) => KINDS[kind][0], 0.16], ["Box", ({ name }) => shortName(name), 0.35], ["Holds", ({ id }) => holds(id), 0.36]], ({ id, z }) => `${z} ${id}`, ({ id }) => (state.box = id));
      view.onClick("back", () => view.go("stacks"));
      view.onClick("up", move(1));
      view.onClick("down", move(-1));
      view.onClick("sort", () => sortOne(state.stack)());
      view.onClick("read_stack", readStack);
      view.onClick("walk", () => walk(opened()));
    },
    draw(view) {
      const stack = opened();
      if (!stack) return view.go("stacks");
      const box = boxOf(stack);
      const at = stack.boxes.indexOf(box);
      view.tables.boxes.show([...stack.boxes].reverse(), box);
      const free = canChange() && !work.busy;
      view.show("up", free && at < stack.boxes.length - 1);
      view.show("down", free && at > 0);
      view.show("sort", free && stack.steps.length > 0);
      view.write("read_stack", work.busy ? "Stop" : "Read all");
      const held = read.get(box.id);
      const furni = held && furniOf(held);
      view.card("box", {
        picture: pictureOf(stack, box.id, () => view.render()),
        title: titleOf(box.name),
        from: `${KINDS[box.kind][0]}, height ${height(box.z)}, tile ${place(stack)}`,
        status: held ? [furni ? `${furni} furni picked` : "No furni picked", waitOf(held)].filter(Boolean).join(", ") : silent.has(box.id) ? "No answer" : "Not read yet",
        tone: held ? INK.green : silent.has(box.id) ? INK.red : INK.grey,
        counts: held && textOf(held),
        line: held && variablesOf(held).join(", "),
        buttons: [["Open", () => oc.send("Open", box.id)], ["Show", () => show(box.id)], ...(work.busy ? [] : [[held ? "Read again" : "Read", readOne(box.id)]])],
      });
    },
  },
  sort: {
    xml: (w, h) => {
      const left = Math.min(HALF, Math.floor(w * 0.45));
      const [top, right] = [LIST - 10, left + 8];
      const wide = w - right;
      const button = Math.min(130, (wide - 8) / 2);
      const high = Math.min(166, h - top - 66);
      return xml.about(0, 0, w, "sort", "none") +
        xml.action(w - 112, 10, 100, "stop_sort", "Stop", "red", 30) + xml.background(12, 60, w - 136, 16, "ff0b0b0b", "bar", xml.background(1, 1, w - 138, 14, "ffe9e9e1", "", xml.background(1, 1, w - 140, 12, "ff3f9b4c", "bar_done", xml.background(0, 0, w - 140, 5, "ff6cc07a", "bar_shine")))) +
        xml.heading(2, xml.CARD + 10, "Order") + xml.table(0, top, left, high, "order") +
        xml.container(0, top + high + 8, left, 26, "order_buttons", row(0, left, [["order_up", "Up"], ["order_down", "Down"]])) +
        xml.checkbox(0, top + high + 42, left, "auto", "Sort when I place a box") +
        xml.heading(right + 2, xml.CARD + 10, "", "wrong_title") + xml.table(right, top, wide, h - top - 36, "wrong") +
        xml.action(w - button, h - 28, button, "sort_one", "Sort this stack", "", 28) + xml.action(w - button * 2 - 8, h - 28, button, "open_one", "Boxes", "", 28);
    },
    setUp(view) {
      view.table("order", [["", (kind) => options.order.indexOf(kind) + 1, 0.2], ["Kind", (kind) => KINDS[kind][1], 0.8]], (kind) => `${options.order.indexOf(kind)} ${kind}`, (kind) => (state.order = kind));
      view.table("wrong", [["Tile", place, 0.27], ["To move", ({ boxes, steps }) => (steps.length ? `${steps.length} of ${boxes.length}` : ""), 0.3], ["", ({ why }) => why, 0.43]], ({ key }) => key, ({ key }) => (state.wrong = key));
      view.box("auto", options.ref("auto"));
      view.onClick("stop_sort", stop);
      view.onClick("order_up", reorder(-1));
      view.onClick("order_down", reorder(1));
      view.onClick("sort_one", () => sortOne(picked().key)());
      view.onClick("open_one", () => {
        const stack = picked();
        state.find = state.kind = "";
        view.fill("find", "");
        openStack({ ...stack, found: stack.boxes });
      });
    },
    draw(view) {
      const list = wrong();
      const stack = picked();
      const jobs = list.filter(({ steps }) => steps.length);
      const free = canChange() && !work.busy;
      view.tables.order.show(options.order, state.order || options.order[0]);
      view.tables.wrong.show(list, stack);
      view.write("wrong_title", list.length ? `Not in order (${list.length.toLocaleString("en")})` : "Not in order");
      view.show("sort_one", free && stack?.steps.length > 0);
      view.show("open_one", Boolean(stack));
      view.show("order_buttons", !work.busy);
      for (const name of ["bar", "stop_sort"]) view.show(name, work.busy);
      const all = stacks();
      if (work.busy) {
        const full = view.find("bar").width - 4;
        for (const name of ["bar_done", "bar_shine"]) view.find(name).width = Math.max(1, Math.round((full * work.done) / Math.max(1, work.total)));
        return view.card("sort", { title: work.title, from: `${work.done.toLocaleString("en")} of ${boxes(work.total)}` });
      }
      const moves = jobs.reduce((sum, { steps }) => sum + steps.length, 0);
      view.card("sort", {
        title: !all.length ? "No wired here" : list.length ? `${many(list.length, "stack")} not in order` : "Every stack is in order",
        from: all.length ? `${many(all.length, "stack")}, ${boxes(all.reduce((sum, { boxes }) => sum + boxes.length, 0))}` : "",
        status: work.failed ? work.note : all.length && !canChange() ? "No rights here" : moves ? `${boxes(moves)} to move` : "",
        tone: work.failed ? INK.red : INK.amber,
        buttons: jobs.length && free ? [["Sort all", doing("sorting", sortAll)]] : [],
      });
    },
  },
};
const picked = () => {
  const list = wrong();
  return list.find(({ key }) => key === state.wrong) ?? list[0] ?? null;
};

const view = new View({
  id: "wired_tools",
  title: "Wired tools",
  sections: [["stacks", "Stacks"], ["sort", "Sort"]],
  pages,
  head: (page) => {
    const all = stacks();
    const now = work.busy ? `${work.title}, ${work.done.toLocaleString("en")} of ${work.total.toLocaleString("en")}` : `${many(all.length, "stack")}, ${boxes(all.reduce((sum, { boxes }) => sum + boxes.length, 0))}`;
    return [page === "sort" ? "Sort" : "Stacks", now];
  },
  foot: () => [ext.game.room ? (room.id ? roomName() : `Room ${ext.game.room.id}`) : "No room", !ext.game.room ? "" : canChange() ? "You can change wired" : "You can only look"],
  watch: [state, options, changes, work],
  command: ":wired",
});
options.watch(() => options.auto && ext.game.room && !work.busy && whole().catch(() => {}));

// Only what is picked in the editor. The player still saves the box.
ext.ui.command(":cw", () => {
  const editor = engine()?.roomEvents?.wiredCtrl;
  if (!editor?._editing) return ext.ui.toast("Open a wired box first");
  const amount = editor.getStuffIds().length + editor.getStuffIds2().length;
  editor.clearStuffPicks();
  ext.ui.toast(amount ? `${amount} furni let go` : "Nothing was picked");
});
