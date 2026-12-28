const ext = oc.extension();

const RECENT = 20;
const KINDS = { Run: 9, Open: 8, Command: 7, Room: 5, Person: 4, "In room": 3, Extension: 2, Catalog: 1 };

const plain = (text) => String(text ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// Every word typed has to be in it; a match at the start of the name counts most.
function scoreOf(item, words) {
  const name = plain(item.name);
  const more = plain(item.more);
  let total = 0;
  for (const word of words) {
    const at = name.indexOf(word);
    if (at === 0) total += 100;
    else if (at > 0 && /\W/.test(name[at - 1])) total += 70;
    else if (at > 0) total += 40;
    else if (more.includes(word)) total += 20;
    else return 0;
  }
  total += name === words.join(" ") ? 200 : 0;
  // Turning an extension on or off is rarely what was meant.
  return item.kind === "Extension" ? total / 4 : total;
}

// Without a search: what was used last, then every window.
function search(items, query, recent = [], most = 100) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const used = new Map(recent.map((key, at) => [key, RECENT - at]));
  if (!words.length) {
    const last = recent.map((key) => items.find((item) => item.key === key)).filter(Boolean);
    const windows = items.filter((item) => item.kind === "Open" && !used.has(item.key)).sort((a, b) => a.name.localeCompare(b.name));
    return [...last, ...windows].slice(0, most);
  }
  return items
    .map((item) => [scoreOf(item, words), item])
    .filter(([score]) => score > 0)
    .map(([score, item]) => [score + (used.has(item.key) ? 30 + used.get(item.key) : 0) + KINDS[item.kind], item])
    .sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length || a[1].name.localeCompare(b[1].name))
    .slice(0, most)
    .map(([, item]) => item);
}

const remembered = (recent, key) => [key, ...recent.filter((each) => each !== key)].slice(0, RECENT);

ext.parts = { ...ext.parts, search, remembered };
