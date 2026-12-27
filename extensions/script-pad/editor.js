const ext = oc.extension();
const { scripts, live, find, update, textOf, save, write, doubt, take, launch, stop, statusOf, outputOf, clear, pieces, COLOURS, NAME } = ext.parts;
const WIDTH = Math.min(760, innerWidth - 60);
const HEIGHT = Math.min(600, innerHeight - 60);
const LINE = 18;
const PAD = 8;
const COLOUR_UP_TO = 60_000;
const RED = "#c0392b";
const FONT = { font: `12px/${LINE}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`, fontVariantLigatures: "none", letterSpacing: "0", tabSize: "2", whiteSpace: "pre", margin: "0" };
const FULL = { position: "absolute", inset: "0" };

const state = ext.state({ id: 0 });
const own = new Set();
let area = null;

const pad = ext.ui.html({ title: "Script", id: "editor", width: WIDTH, height: HEIGHT, watch: [state, scripts, live] }, (h, view) => {
  const script = () => find(state.id);
  const text = () => (script() ? textOf(script()) : "");
  const running = () => statusOf(state.id).state === "running";
  const doubtful = (part) => part && /[(`=\n]/.test(part) && !own.has(part) && !scripts.find((one) => textOf(one).includes(part));

  const numbers = h("pre", { style: { ...FONT, ...FULL, padding: `${PAD}px 6px`, textAlign: "right", color: "#999999" } });
  const gutter = h("div", { style: { position: "relative", flex: "none", overflow: "hidden", background: "#ecece4", borderRight: "1px solid #cfcfc5" } }, numbers);
  const paint = h("pre", { "aria-hidden": "true", style: { ...FONT, ...FULL, inset: "0 auto auto 0", padding: `${PAD}px`, color: "#222222", pointerEvents: "none" } });
  area = h("textarea", {
    "aria-label": "Code", spellcheck: "false", autocapitalize: "off", autocomplete: "off", wrap: "off",
    style: { ...FONT, ...FULL, width: "100%", height: "100%", boxSizing: "border-box", padding: `${PAD}px`, border: "none", outline: "none", resize: "none", overflow: "auto", background: "transparent", color: "transparent", caretColor: "#222222", userSelect: "text" },
    onscroll: () => follow(),
    onbeforeinput: (event) => {
      if (/^insertFrom(Paste|Drop)/.test(event.inputType) && doubtful((event.data ?? event.dataTransfer?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n"))) doubt(state.id);
    },
    oninput: () => {
      write(state.id, area.value);
      draw();
    },
    oncopy: () => own.add(area.value.slice(area.selectionStart, area.selectionEnd)),
    oncut: () => own.add(area.value.slice(area.selectionStart, area.selectionEnd)),
    onkeydown: (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Tab") indent(event.shiftKey);
      else if (event.key === "Enter") insert(`\n${area.value.slice(0, area.selectionStart).split("\n").at(-1).match(/^[ \t]*/)[0]}${/[{([]$/.test(area.value.slice(0, area.selectionStart)) ? "  " : ""}`);
      else if (event.key === "Escape") return area.blur();
      else return;
      event.preventDefault();
    },
  });
  // Typed by the browser, so undo keeps working.
  const insert = (words) => {
    if (!words && area.selectionStart === area.selectionEnd) return;
    if (document.execCommand(words ? "insertText" : "delete", false, words)) return;
    area.setRangeText(words, area.selectionStart, area.selectionEnd, "end");
    area.dispatchEvent(new Event("input"));
  };
  const indent = (back) => {
    const { value, selectionStart: from, selectionEnd: to } = area;
    if (!back && !value.slice(from, to).includes("\n")) return insert("  ");
    const first = value.lastIndexOf("\n", from - 1) + 1;
    const until = to > from && value[to - 1] === "\n" ? to - 1 : to;
    const lines = value.slice(first, until);
    const moved = lines.split("\n").map((line) => (back ? line.replace(/^(\t| {1,2})/, "") : line && `  ${line}`)).join("\n");
    if (moved === lines) return;
    area.setSelectionRange(first, until);
    insert(moved);
    if (from === to) area.setSelectionRange(Math.max(first, from + moved.length - lines.length), Math.max(first, from + moved.length - lines.length));
    else area.setSelectionRange(first, first + moved.length);
  };
  const follow = () => {
    paint.style.transform = `translate(${-area.scrollLeft}px, ${-area.scrollTop}px)`;
    numbers.style.transform = `translateY(${-area.scrollTop}px)`;
  };
  let drawn = null;
  const draw = () => {
    const { value } = area;
    const { state: how, line: bad = 0 } = statusOf(state.id);
    const wrong = how === "failed" ? bad : 0;
    if (drawn?.value === value && drawn.wrong === wrong) return;
    drawn = { value, wrong };
    // A last empty line has no height in a pre without something after it.
    paint.replaceChildren(...(value.length > COLOUR_UP_TO ? [value] : pieces(value).map(([kind, part]) => (COLOURS[kind] ? h("span", { style: { color: COLOURS[kind] } }, part) : part))), "\n ");
    const count = value.split("\n").length;
    numbers.replaceChildren(...Array.from({ length: count }, (_, at) => (at + 1 === wrong ? h("b", { style: { color: RED } }, `${at + 1}\n`) : `${at + 1}\n`)));
    gutter.style.width = `${String(count).length * 7.3 + 20}px`;
    follow();
  };
  const goTo = (line) => {
    const lines = area.value.split("\n");
    const from = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    area.focus();
    area.setSelectionRange(from, from + (lines[line - 1]?.length ?? 0));
    area.scrollTop = Math.max(0, (line - 1) * LINE - area.clientHeight / 2);
  };

  const name = h("input", {
    class: "oc-input", "aria-label": "Name", maxlength: NAME, style: { width: "240px", height: "28px" },
    onchange: () => update(state.id, { name: name.value.trim() || script()?.name }),
  });
  const run = h("button", { class: "oc-button oc-primary", style: { width: "90px" }, onclick: () => (running() ? stop(state.id) : launch(state.id)) });
  const keep = h("button", { class: "oc-button", style: { width: "90px" }, onclick: () => save(state.id) }, "Save");
  const lines = h("div", { class: "oc-scroll", style: { background: "#ffffff" } });
  const row = ({ time, text: words, line, bad }) =>
    h("div", { class: "oc-mono", style: { display: "flex", gap: "10px", padding: "2px 8px", color: bad ? RED : "#333333", cursor: line ? "pointer" : "text" }, onclick: line ? () => goTo(line) : null },
      h("span", { style: { flex: "none", color: "#999999" } }, time),
      h("span", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", minWidth: "0" } }, line ? `Line ${line}: ${words}` : words));

  let opened = 0;
  view.effect(() => {
    view.element.style.visibility = live.asking ? "hidden" : "";
    if (!script()) return view.close();
    view.setTitle(script().name);
    if (view.element.getRootNode().activeElement !== name) name.value = script().name;
    if (area.value !== text() || opened !== state.id) {
      area.value = text();
      area.setSelectionRange(0, 0);
      area.scrollTo(0, 0);
      opened = state.id;
    }
    run.textContent = running() ? "Stop" : "Run";
    keep.disabled = script().draft === null;
    draw();
  });
  const keys = new WeakMap();
  let number = 0;
  view.list(lines, () => outputOf(state.id), (line) => keys.get(line) ?? keys.set(line, ++number).get(line), row);
  let last = null;
  view.effect(() => {
    const end = outputOf(state.id).at(-1);
    if (end !== last) lines.scrollTop = lines.scrollHeight;
    last = end;
  });
  const states = { running: ["Running", COLOURS.string], failed: ["Stopped by an error", RED], done: ["Done", COLOURS.string], stopped: ["Stopped", "#777777"], "": ["Not run yet", "#777777"] };
  const status = h("span", { class: "oc-grow", style: { fontWeight: "700", textAlign: "right" } });
  view.effect(() => {
    const [words, tone] = states[statusOf(state.id).state];
    status.textContent = words;
    status.style.color = tone;
  });

  return h("div", {
    class: "oc-body",
    onkeydown: (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() === "s") save(state.id);
      else if (event.key === "Enter") launch(state.id);
      else return;
      event.preventDefault();
    },
  },
    h("div", { class: "oc-bar" }, name, status, run, keep),
    h("div", { style: { flex: "1", minHeight: "0", display: "flex", margin: "10px 12px 0", background: "#ffffff", border: "1px solid #8a8f93" } }, gutter, h("div", { style: { position: "relative", flex: "1", minWidth: "0", overflow: "hidden" } }, paint, area)),
    h("div", { class: "oc-row", style: { flex: "none", padding: "6px 12px 4px" } }, h("span", { class: "oc-label oc-grow" }, "Output"),
      view.show(h("button", { class: "oc-button oc-small", onclick: () => clear(state.id) }, "Clear"), () => outputOf(state.id).length)),
    h("div", { style: { flex: "none", height: "120px", display: "flex", margin: "0 12px 12px", border: "1px solid #8a8f93" } }, lines));
});
const edit = (id) => {
  state.id = id;
  pad.open();
  ext.setTimeout(() => area?.focus(), 50);
};

// One window for text that goes out and text that comes in.
const sheet = ext.state({ text: "", taking: false, done: null, turn: 0 });
const paper = ext.ui.html({ title: "Script text", id: "text", width: Math.min(560, innerWidth - 10), height: Math.min(420, innerHeight - 40), watch: sheet }, (h, view) => {
  const page = h("textarea", { class: "oc-mono", "aria-label": "Script text", spellcheck: "false", wrap: "off", style: { ...FONT, flex: "1", minHeight: "0", padding: `${PAD}px`, border: "1px solid #8a8f93", outline: "none", resize: "none", background: "#ffffff", color: "#222222" } });
  const button = h("button", {
    class: "oc-button oc-primary", style: { width: "100px" },
    onclick: async () => {
      if (sheet.taking) {
        const added = take(page.value);
        if (!added.length) return ext.ui.toast("No script in this text");
        ext.ui.toast(added.length === 1 ? `Imported ${added[0].name}` : `Imported ${added.length} scripts`);
        sheet.done?.(added[0].id);
        return view.close();
      }
      page.focus();
      page.select();
      const copied = await navigator.clipboard.writeText(page.value).then(() => true, () => document.execCommand("copy"));
      ext.ui.toast(copied ? "Copied" : "Copy failed");
    },
  });
  let turn = 0;
  view.effect(() => {
    view.setTitle(sheet.taking ? "Import" : "Export");
    button.textContent = sheet.taking ? "Import" : "Copy";
    page.readOnly = !sheet.taking;
    if (turn === sheet.turn) return;
    turn = sheet.turn;
    page.value = sheet.text;
    page.setSelectionRange(0, 0);
  });
  view.focus = () => page.focus();
  return h("div", { class: "oc-body", style: { padding: "12px", gap: "10px" } }, page, h("div", { class: "oc-row", style: { justifyContent: "flex-end" } }, button));
});
const showText = (text, done = null) => {
  paper.close();
  Object.assign(sheet, { text, taking: Boolean(done), done, turn: sheet.turn + 1 });
  paper.open();
  ext.setTimeout(() => paper.focus?.(), 50);
};

ext.parts = { ...ext.parts, edit, showText, editing: state };
