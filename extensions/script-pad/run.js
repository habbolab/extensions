const ext = oc.extension();
const { find, update, save, scripts } = ext.parts;
const AsyncFunction = (async () => {}).constructor;
const EVENTS = ["chat", "shout", "whisper", "message", "userJoin", "userLeave", "furniAdd", "furniMove", "furniRemove", "roomEnter", "roomLeave", "login", "connect", "disconnect"];
const LINES = 300;
const LONG = 1000;
const SHORTEST = 50;

const live = ext.state({ changes: 0, asking: false });
const runs = new Map();
const results = new Map();
const outputs = new Map();
const blamed = new WeakMap();
const changed = () => live.changes++;

const outputOf = (id) => outputs.get(id) ?? [];
const print = (id, text, line = 0, bad = false) => {
  const lines = outputs.get(id) ?? outputs.set(id, []).get(id);
  lines.push({ time: new Date().toLocaleTimeString("en-GB"), text: text.slice(0, LONG), line, bad });
  if (lines.length > LINES) lines.splice(0, lines.length - LINES);
  changed();
};
const clear = (id) => {
  outputs.delete(id);
  changed();
};
const shown = (value) => {
  if (typeof value == "string") return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value == "function") return `function ${value.name}`;
  try {
    return JSON.stringify(ext.packets.plain(value)) ?? String(value);
  } catch {
    return String(value);
  }
};

const fileOf = (id) => `script-${id}.js`;
const lineIn = (error, file) => {
  const at = String(error?.stack ?? "").split(`${file}:`)[1];
  return parseInt(at, 10) || 0;
};
const compile = (names, code, file) => new AsyncFunction(...names, `"use strict";${code}\n//# sourceURL=${file}`);
// How many lines the browser puts above the code is not the same everywhere.
const above = compile([], "throw new Error()", "probe.js")().catch((error) => Math.max(0, lineIn(error, "probe.js") - 1));
// A function that does not parse does not tell where, a script on the page does. It stops at once, so a text
// that closes the function by itself runs nothing.
const faultLine = (names, code) => {
  let line = 0;
  const hear = (event) => {
    line = event.error === 0 ? 0 : event.lineno;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  addEventListener("error", hear, true);
  const probe = Object.assign(document.createElement("script"), { textContent: `throw 0;(async (${names}) => {"use strict";${code}\n})` });
  document.head.append(probe);
  probe.remove();
  removeEventListener("error", hear, true);
  return Math.min(line, code.split("\n").length);
};

const end = (run, result) => {
  if (runs.get(run.id) !== run) return;
  runs.delete(run.id);
  results.set(run.id, result);
  run.own.dispose();
  oc.sdk.contexts.delete(run.own.id);
  changed();
};
const stop = (id) => runs.has(id) && end(runs.get(id), { state: "stopped" });
const fail = (run, error, line = 0) => {
  if (runs.get(run.id) !== run) return;
  const found = line || Math.max(0, lineIn(error, fileOf(run.id)) - run.above);
  print(run.id, shown(error), found, true);
  end(run, { state: "failed", line: found });
};

// What a script gets. All of it belongs to an extension of its own, so stopping that takes everything back. A promise
// that is still open then stays open: nothing after its await runs.
const scopeOf = (run) => {
  const { own, id } = run;
  const need = () => {
    if (!own.active) throw new Error("the script was stopped");
  };
  const held = (promise) =>
    new Promise((done, failed) =>
      promise.then((value) => own.active && done(value), (error) => {
        if (!own.active) return;
        if (error instanceof Error) blamed.set(error, run);
        failed(error);
      }));
  const tool = (run) => (...args) => {
    need();
    const result = run(...args);
    return typeof result?.then == "function" ? Object.assign(held(result), { cancel: result.cancel }) : result;
  };
  const tools = (of) => new Proxy({}, { get: (_, key) => (typeof of[key] != "function" || /^[A-Z]/.test(String(key)) ? of[key] : tool(of[key])) });
  const kept = () => ext.storage.get(`kept:${id}`, {});
  const keep = (values) => ext.storage.set(`kept:${id}`, values);
  const every = (ms, fn) => {
    let busy = false;
    return own.setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await fn();
      } finally {
        busy = false;
      }
    }, Math.max(SHORTEST, Number(ms) || 0));
  };
  const later = (fn, ms, ...args) => own.setTimeout(() => fn(...args), ms);
  const undo = (off) => off?.();
  return {
    on: tool((event, fn) => {
      if (!EVENTS.includes(event)) throw new Error(`there is no event ${event}, only ${EVENTS.join(", ")}`);
      return own.game.on(event, fn);
    }),
    packets: tools(own.packets),
    game: tools(own.game),
    say: tool((text) => own.game.say(text)),
    walk: tool((x, y) => own.game.walk(x, y)),
    wait: tool((ms) => new Promise((done) => own.setTimeout(done, ms))),
    every: tool(every),
    log: tool((...values) => print(id, values.map(shown).join(" "))),
    storage: {
      get: (key, fallback) => kept()[key] ?? fallback,
      set: tool((key, value) => keep({ ...kept(), [key]: value })),
      remove: tool((key) => keep(Object.fromEntries(Object.entries(kept()).filter(([name]) => name !== key)))),
    },
    ui: { toast: tool((text) => ext.ui.toast(text, { title: run.name })) },
    // Timers of the page itself, and what is reached through oc, would go on after Stop.
    setTimeout: tool(later),
    setInterval: tool((fn, ms, ...args) => every(ms, () => fn(...args))),
    clearTimeout: undo,
    clearInterval: undo,
    oc: undefined,
  };
};

const start = async (id) => {
  const script = find(id);
  if (!script) return;
  stop(id);
  const run = { id, name: script.name, own: oc.extension(`${ext.id}/${id}`, { name: script.name }), above: 0 };
  runs.set(id, run);
  changed();
  run.above = await above;
  if (runs.get(id) !== run) return;
  const scope = scopeOf(run);
  const names = Object.keys(scope);
  let work;
  try {
    work = compile(names, script.code, fileOf(id));
  } catch (error) {
    return fail(run, error, faultLine(names, script.code));
  }
  try {
    await work(...Object.values(scope));
    if (run.own._disposers?.length === 0) end(run, { state: "done" });
  } catch (error) {
    fail(run, error);
  }
};

ext.on("extension-error", ({ id, error }) => {
  const run = [...runs.values()].find(({ own }) => own.id === id);
  if (run) fail(run, error);
});
// Work a script did not wait for.
ext.listen(window, "unhandledrejection", ({ reason }) => {
  const run = blamed.get(reason) ?? [...runs.values()].find(({ id }) => lineIn(reason, fileOf(id)));
  if (run) fail(run, reason);
});
ext.own(() => [...runs.keys()].forEach(stop));

const ask = async (text, options) => {
  live.asking = true;
  try {
    return await ext.ui.confirm(text, options);
  } finally {
    live.asking = false;
  }
};
const trust = async (id, yes = "Run") => {
  const script = find(id);
  if (script.trusted) return true;
  if (!(await ask(`${script.name} has code from somewhere else. A script can do everything you can do in the game. Run it only when you know what it does.`, { title: script.name, yes }))) return false;
  if (find(id)?.code !== script.code || !update(id, { trusted: true })) return false;
  return true;
};
const launch = async (id) => {
  save(id);
  if (await trust(id)) start(id);
};
const statusOf = (id) => {
  if (runs.has(id)) return { state: "running" };
  return results.get(id) ?? { state: "" };
};

const startAll = () => {
  for (const { id, auto, trusted } of scripts) if (auto && trusted && !runs.has(id)) start(id);
};
if (ext.game.me?.id > 0) startAll();
ext.on("login", startAll);

ext.parts = { ...ext.parts, live, launch, start, stop, trust, ask, statusOf, outputOf, clear };
