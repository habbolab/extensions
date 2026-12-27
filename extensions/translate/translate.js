const ext = oc.extension();
const { xml, INK, View, LANGUAGES, options, work, nameOf, api, serverOn, useServer, askServer, download, survey, forget, lines } = ext.parts;
const { about, table, heading, menu, checkbox, field, action, CARD } = xml;

const SHOWS = [["both", "Both"], ["only", "Only translated"], ["window", "Only in this window"], ["off", "Off"]];
const state = ext.state({ line: 0 });
const chosen = () => lines.find(({ id }) => id === state.line);

const thirds = (w) => [0, 1, 2].map((at) => Math.round((at * (w + 8)) / 3));
const wideOf = (w) => Math.floor((w + 8) / 3) - 8;

const partOf = ({ kind, from, to }) => (kind === "detector" ? "Telling languages apart" : `${nameOf(from)} to ${nameOf(to)}`);
const status = () => {
  const here = Boolean(api("Translator"));
  const from = [here && "In this browser", serverOn() && new URL(options.agreed).host].filter(Boolean).join(", then ");
  if (!here && !serverOn()) return { title: "No translator", from: "This browser has none", status: "Set up your own server", tone: INK.amber };
  const title = work.busy ? "Translating" : "Ready";
  const loading = work.needs.find((need) => need.state === "downloading");
  if (loading) return { title: "Downloading", from, status: `${partOf(loading)}, ${Math.round(loading.progress * 100)}%`, tone: INK.amber };
  const needed = work.needs.filter((need) => need.state === "needed" || need.state === "failed");
  if (needed.length) {
    const failed = needed.find((need) => need.state === "failed");
    return { title: failed ? "Download failed" : "Not downloaded yet", from, status: needed.length > 1 ? `${partOf(needed[0])}, and ${needed.length - 1} more` : partOf(needed[0]), tone: INK.amber, needed: true };
  }
  if (serverOn() && work.problem) return { title: here ? title : "Waiting for the server", from, status: work.problem, tone: INK.red };
  const never = work.needs.find((need) => need.state === "unavailable");
  if (never && !serverOn()) return { title, from, status: `${partOf(never)} is not possible here`, tone: INK.amber };
  return { title, from, status: `${nameOf(options.speak)} here, ${nameOf(options.read)} for you`, tone: INK.green };
};

const main = {
  xml: (w, h) => {
    const [first, second, third] = thirds(w);
    const wide = wideOf(w);
    const top = CARD + 8;
    return about(0, 0, w, "about", "none") +
      heading(first + 2, top, "You read") + menu(first, top + 20, wide, "read") + heading(second + 2, top, "This room speaks") + menu(second, top + 20, wide, "speak") + heading(third + 2, top, "In the chat") + menu(third, top + 20, wide, "show") +
      table(0, top + 54, w, h - top - 54, "lines");
  },
  setUp(view) {
    view.menu("read", LANGUAGES, options.ref("read"));
    view.menu("speak", LANGUAGES, options.ref("speak"));
    view.menu("show", SHOWS, options.ref("show"));
    view.table("lines", [["Who", ({ name }) => name, 0.18], ["Said", ({ said }) => said, 0.41], ["Translated", ({ translated, problem }) => translated || problem, 0.41]], ({ id }) => id, ({ id }) => (state.line = id));
  },
  draw(view) {
    const line = chosen();
    view.tables.lines.show(lines.toArray().reverse(), line);
    const now = status();
    view.card("about", {
      ...now, counts: line ? `${line.name}: ${line.said}` : "", line: line ? line.translated || line.problem : "",
      buttons: [
        now.needed && ["Download", () => download()],
        !api("Translator") && !serverOn() && ["Your server", () => view.go("options")],
        line?.translated && ["Copy", () => navigator.clipboard?.writeText(line.translated).then(() => ext.ui.toast("Copied"), () => ext.ui.toast("Could not copy"))],
      ].filter(Boolean),
    });
  },
};

const serverRef = {
  get: () => options.server,
  set: ext.guard(async (on) => {
    options.server = false;
    if (on) await useServer().catch((error) => ext.ui.toast(error.message));
    view.render();
    forget();
  }, "your server"),
};
const page = {
  xml: (w) => {
    const [first, second, third] = thirds(w);
    return heading(2, 0, "Also translate") + checkbox(first, 22, 150, "wired", "Wired messages") + checkbox(second, 22, 150, "bots", "Bots") + checkbox(third, 22, 150, "pets", "Pets") +
      heading(2, 60, "What you say") + checkbox(0, 82, 300, "own", "Put it in the language of this room") +
      heading(2, 120, "Your own server") + checkbox(0, 142, 200, "server", "Use my server") +
      field(0, 170, w - 230, "address", "https://") + field(w - 222, 170, 150, "key", "Key") + action(w - 64, 170, 64, "test", "Test", "", 24) +
      xml.line(2, 202, w - 4, "server_state", { ink: INK.grey });
  },
  setUp(view) {
    for (const name of ["wired", "bots", "pets", "own"]) view.box(name, options.ref(name));
    view.box("server", serverRef);
    view.find("key").displayAsPassword = true;
    view.fill("address", options.address);
    view.fill("key", options.key);
    view.typed("address", (address) => (options.address = address.trim()));
    view.typed("key", (key) => (options.key = key.trim()));
    view.onClick("test", () => test());
  },
  draw(view) {
    view.show("test", serverOn());
    view.write("server_state", serverOn() ? tested || work.problem || `On, ${new URL(options.agreed).host}` : options.server ? "Off, the address changed" : "Off", view.w - 4);
  },
};
let tested = "";
const test = ext.guard(async () => {
  tested = "Testing";
  view.render();
  const [from, to] = options.read === "en" ? ["en", options.speak === "en" ? "es" : options.speak] : ["en", options.read];
  tested = await askServer("Good morning", from, to, true).then(({ text }) => `It works: ${text}`, (error) => error.message);
  view.render();
}, "the test");

const view = new View({
  id: "translate", title: "Translate", watch: [options, work, lines, state], command: ":translate",
  sections: [["lines", "Lines"], ["options", "Options"]],
  pages: { lines: main, options: page },
  head: (name) => (name === "lines" ? ["Translate", lines.length ? `${lines.length} ${lines.length === 1 ? "line" : "lines"}` : "Nothing translated yet"] : ["Options", ""]),
  onOpen: survey,
});

const languages = () => `${options.read} ${options.speak}`;
let before = languages();
options.watch(() => {
  if (before === languages()) return;
  before = languages();
  forget();
});

ext.parts = { ...ext.parts, view, state };
