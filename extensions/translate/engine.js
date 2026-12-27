const ext = oc.extension();

// Only languages the font of the client can write.
const LANGUAGES = [
  ["bg", "Bulgarian"], ["hr", "Croatian"], ["cs", "Czech"], ["da", "Danish"], ["nl", "Dutch"], ["en", "English"], ["fi", "Finnish"], ["fr", "French"], ["de", "German"], ["el", "Greek"], ["hu", "Hungarian"], ["id", "Indonesian"], ["it", "Italian"], ["lt", "Lithuanian"],
  ["no", "Norwegian"], ["pl", "Polish"], ["pt", "Portuguese"], ["ro", "Romanian"], ["ru", "Russian"], ["sk", "Slovak"], ["sl", "Slovenian"], ["es", "Spanish"], ["sv", "Swedish"], ["tr", "Turkish"], ["uk", "Ukrainian"],
];
const NAMES = new Map(LANGUAGES);
const HOTELS = { us: "en", br: "pt" };
const SURE = 0.6;
const PATIENCE = 15000;
const REST = 20000;
const WAITING = 12;
const SERVER_GAP = 300;
const KEPT = 500;

const codeOf = (code) => {
  const short = String(code ?? "").toLowerCase().split(/[-_]/)[0];
  return { nb: "no", nn: "no" }[short] ?? short;
};
const nameOf = (code) => NAMES.get(code) ?? String(code).toUpperCase();
const hotel = String(oc.session?.server ?? "hhus").slice(2);
const local = codeOf(globalThis.navigator?.language);
const spoken = HOTELS[hotel] ?? hotel;

const options = ext.state({
  read: NAMES.has(local) ? local : "en", speak: NAMES.has(spoken) ? spoken : "en",
  show: "both", wired: false, bots: false, pets: false, own: false, server: false, address: "", key: "", agreed: "",
}, { persist: "options" });
const work = ext.state({ needs: [], problem: "", busy: 0, done: 0 });

const within = (promise, ms = PATIENCE) => {
  let stop;
  const late = new Promise((_, fail) => (stop = ext.setTimeout(() => fail(new Error("It takes too long")), ms)));
  return Promise.race([promise, late]).finally(() => stop());
};

// The translator of the browser itself: nothing leaves the computer. Its languages are downloaded once, after a click.
const api = (name) => (typeof globalThis[name]?.create == "function" && typeof globalThis[name].availability == "function" ? globalThis[name] : null);
const made = new Map();
const idOf = ({ kind, from, to }) => (kind === "detector" ? kind : `${from}>${to}`);
const askOf = ({ kind, from, to }) => (kind === "detector" ? undefined : { sourceLanguage: from, targetLanguage: to });
const apiOf = ({ kind }) => api(kind === "detector" ? "LanguageDetector" : "Translator");
const note = (part, state, progress = 0) => {
  const others = work.needs.filter((need) => idOf(need) !== idOf(part));
  work.needs = state ? [...others, { ...part, state, progress }] : others;
};
const create = (part, extra) => {
  const id = idOf(part);
  if (!made.has(id)) {
    const making = Promise.resolve(apiOf(part).create({ ...askOf(part), ...extra }));
    made.set(id, making);
    making.catch(() => made.get(id) === making && made.delete(id));
  }
  return made.get(id);
};
const stateOf = async (part) => {
  if (!apiOf(part)) return "missing";
  if (made.has(idOf(part))) return "available";
  return within(Promise.resolve(apiOf(part).availability(askOf(part))));
};
// Gives the part when it can be used now. One that has to be downloaded first is noted for the window.
const ready = async (part) => {
  if (work.needs.some((need) => idOf(need) === idOf(part) && need.state === "downloading")) return null;
  const state = await stateOf(part);
  if (state === "available") {
    note(part, "");
    return within(create(part));
  }
  if (state === "missing" || (state === "unavailable" && part.kind === "detector")) return null;
  note(part, state === "unavailable" ? "unavailable" : "needed");
  return null;
};
const DETECTOR = { kind: "detector" };
const pair = (from, to) => ({ kind: "pair", from, to });

// Has to be called from a click: browsers only start a download then.
const download = () =>
  Promise.all(work.needs.filter(({ state }) => state !== "downloading" && state !== "unavailable").map(async ({ kind, from, to }) => {
    const part = kind === "detector" ? DETECTOR : pair(from, to);
    note(part, "downloading");
    try {
      await create(part, { monitor: (watched) => watched.addEventListener("downloadprogress", ext.guard(({ loaded }) => note(part, "downloading", loaded), "a download")) });
      note(part, "");
    } catch (error) {
      note(part, "failed");
      ext.log(`${idOf(part)}: ${error?.message ?? error}`);
    }
  }));
const survey = async () => {
  if (!api("Translator")) return void (work.needs = []);
  const parts = [DETECTOR, ...(options.speak === options.read ? [] : [pair(options.speak, options.read), pair(options.read, options.speak)])];
  work.needs = work.needs.filter((need) => need.state === "downloading" || need.to === options.read || need.kind === "detector");
  await Promise.all(parts.map((part) => ready(part).catch(() => note(part, "failed"))));
};

const detect = async (text) => {
  const detector = await ready(DETECTOR).catch(() => null);
  if (!detector) return "";
  const [best] = await within(detector.detect(text));
  const code = codeOf(best?.detectedLanguage);
  return best?.confidence >= SURE && NAMES.has(code) ? code : "";
};

// A server the player set up. Used only after a yes to this very address.
const addressOf = (typed) => {
  let url;
  try {
    url = new URL(String(typed).trim());
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.username) return "";
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "").replace(/\/translate$/, "");
};
let rest = 0;
let last = 0;
const serverOn = () => options.server && Boolean(options.agreed) && options.agreed === addressOf(options.address);
const able = () => Boolean(api("Translator")) || serverOn();
const useServer = async () => {
  const address = addressOf(options.address);
  if (!address) throw new Error("Give the address of your server first, with https");
  if (options.agreed !== address) {
    const yes = await ext.ui.confirm(`What people say, whispers too, and what you translate yourself is sent to ${address}. Use it?`, { title: "Your own server", yes: "Use it", no: "Cancel" });
    if (!yes || addressOf(options.address) !== address) return false;
    options.agreed = address;
  }
  rest = 0;
  work.problem = "";
  options.server = true;
  return true;
};
const toServer = (code) => (code === "no" ? "nb" : code);
const REFUSED = { 401: "The server wants a key", 403: "The server wants a key", 404: "There is no translator at that address", 429: "The server is busy" };
const askServer = async (text, from, to, anyway = false) => {
  if (!serverOn()) throw new Error("No translator");
  if (!anyway && Date.now() < rest) throw new Error(work.problem || "The server is busy");
  const pause = last + SERVER_GAP - Date.now();
  if (pause > 0) await new Promise((done) => ext.setTimeout(done, pause));
  if (!serverOn()) throw new Error("No translator");
  last = Date.now();
  const stop = new AbortController();
  let answered = false;
  try {
    const answer = await within(fetch(`${options.agreed}/translate`, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: stop.signal,
      body: JSON.stringify({ q: text, source: from ? toServer(from) : "auto", target: toServer(to), format: "text", ...(options.key && { api_key: options.key }) }),
    }).then(async (reply) => ({ ok: reply.ok, status: reply.status, said: await reply.json().catch(() => null) })));
    // A language it does not have is no reason to leave it alone for a while.
    answered = answer.status === 400;
    if (!answer.ok) throw new Error(REFUSED[answer.status] ?? String(answer.said?.error ?? `The server says ${answer.status}`).slice(0, 80));
    if (typeof answer.said?.translatedText != "string") throw new Error("The server gives no translation");
    work.problem = "";
    return { text: answer.said.translatedText, from: from || codeOf(answer.said.detectedLanguage?.language) };
  } catch (error) {
    stop.abort();
    const problem = error instanceof TypeError ? "The server does not answer" : error.message;
    work.problem = problem;
    if (!answered) rest = Date.now() + REST;
    throw new Error(problem);
  }
};

const known = new Map();
const keep = (key, result) => {
  known.delete(key);
  known.set(key, result);
  if (known.size > KEPT) known.delete(known.keys().next().value);
  return result;
};
const keyOf = (text, to, mine) => `${to}${mine ? "!" : ""} ${text}`;
const alike = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// `hint` is the language to take when nobody can tell. For what you say yourself it is always taken.
const translate = async (text, to, hint, mine) => {
  const found = await detect(text).catch(() => "");
  const from = mine ? (found === to ? to : hint) : found;
  const guess = from || (hint === to ? "" : hint);
  if (from === to) return { text, from, same: true };
  let result = null;
  if (guess && api("Translator")) {
    const translator = await ready(pair(guess, to)).catch(() => null);
    if (translator) {
      const words = await within(translator.translate(text)).catch(() => null);
      if (words === null && !serverOn()) throw new Error("The translator failed");
      if (words !== null) result = { text: words, from: guess };
    }
  }
  if (!result && serverOn()) result = await askServer(text, from, to);
  if (!result) {
    if (!guess) return { text, from: "", same: true };
    throw new Error(!api("Translator") ? "No translator" : work.needs.some((need) => need.from === guess && need.to === to && need.state === "unavailable") ? `Not from ${nameOf(guess)}` : `${nameOf(guess)} is not downloaded`);
  }
  const clean = String(result.text).replace(/\s+/g, " ").trim();
  return { text: clean, from: result.from, same: !clean || result.from === to || alike(clean) === alike(text) };
};

// One at a time. When a room talks faster than this goes, the oldest lines are left as they are.
const queue = [];
const asked = new Map();
const peek = (text, to) => known.get(keyOf(text, to));
const ask = (text, to, hint, { mine = false } = {}) => {
  const key = keyOf(text, to, mine);
  if (known.has(key)) return Promise.resolve(keep(key, known.get(key)));
  if (asked.has(key)) return asked.get(key);
  const answer = new Promise((done, fail) => {
    const job = { done, fail, mine, run: () => translate(text, to, hint, mine).then((result) => keep(key, result)) };
    if (mine) queue.unshift(job);
    else queue.push(job);
  }).finally(() => asked.delete(key));
  asked.set(key, answer);
  while (queue.length > WAITING) queue.splice(queue.findIndex((job) => !job.mine), 1)[0].fail(new Error("Too many at once"));
  work.busy = queue.length;
  next();
  return answer;
};
let running = false;
const next = async () => {
  if (running || !queue.length) return;
  running = true;
  const job = queue.shift();
  try {
    job.done(await job.run());
    work.done++;
  } catch (error) {
    job.fail(error);
  }
  running = false;
  work.busy = queue.length;
  next();
};
// Another language or server may well know what the last one did not.
const forget = () => {
  known.clear();
  survey();
};

ext.parts = { ...ext.parts, LANGUAGES, options, work, codeOf, nameOf, api, addressOf, serverOn, able, useServer, askServer, download, survey, ask, peek, forget };
