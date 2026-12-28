import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../extensions/", import.meta.url);

const anything = new Proxy(function () {}, {
  get: (_, key) => (key === "then" ? undefined : key === Symbol.toPrimitive ? () => "" : anything),
  apply: () => anything,
});

const packet = (direction, name) => {
  const parts = [];
  const self = { direction, name, parts, append: (value, type) => (parts.push([type, value]), self) };
  return self;
};

const list = (items = []) =>
  Object.assign(items, {
    remove(what) {
      const before = items.length;
      for (let at = items.length - 1; at >= 0; at--) if (typeof what == "function" ? what(items[at]) : items[at] === what) items.splice(at, 1);
      return before - items.length;
    },
    update(what, changes) {
      for (const item of items) if (typeof what == "function" ? what(item) : item === what) Object.assign(item, typeof changes == "function" ? changes(item) : changes);
    },
    watch: () => () => {},
  });

export function load(file, { game = {}, storage = {} } = {}) {
  const intercepts = [];
  const sent = [];
  const injected = [];
  const toasts = [];
  const failures = [];
  const wraps = new Map();
  const store = new Map(Object.entries(storage));
  const heard = [];
  const ext = {
    storage: { get: (key, fallback) => (store.has(key) ? store.get(key) : fallback), set: (key, value) => store.set(key, value), remove: (key) => store.delete(key) },
    state: (initial) => Object.assign({ ...initial }, { ref: () => anything, watch: () => () => {} }),
    list: () => list(),
    settings: {},
    layouts: {},
    packets: {
      intercept: (direction, names, fn) => intercepts.push({ direction, names: [names].flat(), fn }),
      send: (...args) => sent.push(args),
      inject: (value) => injected.push(value),
      waitFor: () => Promise.reject(new Error("no reply")),
      request: () => Promise.reject(new Error("no reply")),
      plain: (values) => values,
    },
    game: { on: () => {}, watch: () => () => {}, room: null, me: null, ready: false, ...game },
    ui: new Proxy({ toast: (text) => toasts.push(text), xml: { node: () => "", variable: () => "" } }, { get: (target, key) => target[key] ?? anything }),
    wrap: (type, method, fn) => wraps.set(`${type}.${method}`, fn),
    setTimeout: (fn, ms) => {
      const timer = setTimeout(fn, Math.min(ms ?? 0, 1));
      return () => clearTimeout(timer);
    },
    setInterval: () => () => {},
    own: () => () => {},
    listen: () => () => {},
    on: () => () => {},
    fail: (error) => failures.push(error),
    guard: (fn) => fn,
    log: () => {},
  };
  const oc = { extension: () => ext, Packet: { of: packet, hex: (bytes) => Buffer.from(bytes).toString("hex") }, class: () => undefined, session: null, onMessage: (name, fn) => (heard.push([name, fn]), () => {}), send: (...args) => sent.push(args) > 0 };
  const context = vm.createContext({ oc, console, window: {}, document: { title: "" }, Buffer, TextDecoder, structuredClone });
  const files = [file].flat();
  // As in the client: the scripts of an extension with several do not see each other's names.
  for (const each of files) {
    const code = readFileSync(new URL(each, ROOT), "utf8");
    vm.runInContext(files.length > 1 ? `(function () {\n${code}\n})();` : code, context, { filename: each });
  }

  const fire = (direction, name, fields = {}) => {
    const message = { direction, name, args: [], values: {}, blocked: false, block() { this.blocked = true; }, ...fields };
    for (const { direction: side, names, fn } of intercepts) {
      if ((side === direction || side === "*") && (names.includes("*") || names.includes(name))) fn(message);
    }
    return message;
  };
  // What oc.onMessage listeners get: the parser of a message.
  const hear = (name, parser) => {
    for (const [each, fn] of heard) if (each === name) fn(parser);
  };
  const run = (each) => vm.runInContext(`(function () {\n${readFileSync(new URL(each, ROOT), "utf8")}\n})();`, context, { filename: each });
  return { ext, oc, context, run, hear, get: (name) => vm.runInContext(name, context), fire, intercepts, sent, injected, toasts, failures, wraps, store };
}

export const settle = (ms = 10) => new Promise((done) => setTimeout(done, ms));
