const ext = oc.extension();
const { xml, INK, View, state, rooms, salesOf, totalsOf, here, read, stop, look, forget } = ext.parts;
const { about, menu, table, CARD } = xml;
const PICK = CARD + 8;
const LIST = CARD + 40;
const MENU = 170;
const DAY = 86_400_000;

const shown = ext.state({ room: 0, list: "sales" });
const number = (value) => value.toLocaleString("en");
const count = (value, word) => `${number(value)} ${word}${value === 1 ? "" : "s"}`;
const creditsOf = (value) => count(value, "credit");
const soldOf = ({ sales, furni }) => `${count(sales, "sale")}, ${number(furni)} furni sold`;
const pad = (value) => String(value).padStart(2, "0");
const whenOf = (at) => {
  const day = new Date(at);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())} ${pad(day.getHours())}:${pad(day.getMinutes())}`;
};
const readOf = (at) => (at ? whenOf(at) : "Not read yet");
const today = () => new Date().setHours(0, 0, 0, 0);
const recent = (sales) => {
  const [now, week] = [totalsOf(sales, today()), totalsOf(sales, today() - 6 * DAY)];
  return `Today ${creditsOf(now.credits)}, 7 days ${creditsOf(week.credits)}`;
};
const stockOf = (chests) => {
  const sum = (coins) => chests.filter((chest) => chest.coins === coins).reduce((total, chest) => total + chest.count, 0);
  return { furni: sum(false), coins: sum(true) };
};

const listed = () =>
  Object.entries(rooms()).map(([id, room]) => {
    const sales = salesOf(room, ext.game.me?.id);
    return { id: Number(id), room, name: room.name || `Room ${id}`, log: sales, ...totalsOf(sales), stock: stockOf(room.chests).furni };
  });
// The room asked for, the one you are in, or the one that earns most.
const chosen = (all) => all.find((each) => each.id === shown.room) ?? all.find((each) => each.id === here()) ?? all[0];

const readButton = () => (state.busy ? ["Stop", stop] : here() && ["Read sales", read]);
const emptyOwner = () => (ext.game.room && !here() ? "This room is not yours" : ext.game.room ? "" : "Go into your shop");

const pages = {};
pages.rooms = {
  xml: (w, h) => about(0, 0, w, "all", "none") + table(0, PICK, w, h - PICK, "rooms"),
  setUp(view) {
    view.table("rooms", [
      ["Room", (each) => each.name, 0.34],
      ["Sales", (each) => number(each.sales), 0.12],
      ["Furni", (each) => number(each.furni), 0.12],
      ["Credits", (each) => number(each.credits), 0.14],
      ["Stock", (each) => number(each.stock), 0.1],
      ["Read", (each) => (each.room.read ? whenOf(each.room.read).slice(5, 16) : ""), 0.18],
    ], (each) => each.id, (each) => (shown.room = each.id));
  },
  draw(view) {
    const all = listed().sort((a, b) => b.credits - a.credits || a.name.localeCompare(b.name));
    const pick = chosen(all);
    view.tables.rooms.show(all, pick);
    const sales = all.flatMap((each) => each.log);
    const total = totalsOf(sales);
    const buttons = [pick && ["Open", () => ((shown.room = pick.id), view.go("room"))], readButton()].filter(Boolean);
    if (!all.length) return view.card("all", { title: "No shop read yet", status: state.busy ? state.step : state.note || emptyOwner(), tone: INK.amber, buttons });
    const read = all.some((each) => each.room.read);
    const first = sales.reduce((oldest, sale) => Math.min(oldest, sale.at), Infinity);
    view.card("all", {
      title: "All rooms",
      from: sales.length ? `Since ${whenOf(first).slice(0, 10)}` : "",
      status: sales.length || read ? `${creditsOf(total.credits)} earned` : "Sales not read yet",
      tone: read ? INK.green : INK.amber,
      counts: sales.length || read ? soldOf(total) : "",
      line: state.busy ? state.step : state.note || (read ? recent(sales) : ""),
      buttons,
    });
  },
};

const LISTS = [["sales", "Sales"], ["buyers", "Buyers"], ["stock", "Stock"]];
const buyersOf = (sales) => {
  const all = new Map();
  for (const sale of sales) {
    const buyer = all.get(sale.buyerId) ?? { id: sale.buyerId, name: sale.buyer, sales: 0, furni: 0, credits: 0 };
    Object.assign(buyer, { sales: buyer.sales + 1, furni: buyer.furni + sale.furni, credits: buyer.credits + sale.credits });
    all.set(sale.buyerId, buyer);
  }
  return [...all.values()].sort((a, b) => b.credits - a.credits || b.furni - a.furni);
};
const holds = (chest) => Object.entries(chest.kinds ?? {}).map(([name, many]) => (many > 1 ? `${many} ${name}` : name)).join(", ");

const COLUMNS = {
  sales: [["When", (sale) => whenOf(sale.at), 0.3], ["Buyer", (sale) => sale.buyer, 0.4], ["Furni", (sale) => number(sale.furni), 0.14], ["Credits", (sale) => number(sale.credits), 0.16]],
  buyers: [["Buyer", (buyer) => buyer.name, 0.46], ["Sales", (buyer) => number(buyer.sales), 0.18], ["Furni", (buyer) => number(buyer.furni), 0.18], ["Credits", (buyer) => number(buyer.credits), 0.18]],
  stock: [["Chest", (chest) => chest.name, 0.3], ["In stock", (chest) => `${number(chest.count)}${chest.coins ? " credits" : ""}`, 0.2], ["Seen inside", holds, 0.5]],
};
const ROWS = { sales: (pick) => pick.log, buyers: (pick) => buyersOf(pick.log), stock: (pick) => pick.room.chests };

pages.room = {
  xml: (w, h) => about(0, 0, w, "shop", "none") + menu(w - MENU, PICK, MENU, "list") + LISTS.map(([name]) => table(0, LIST, w, h - LIST, name)).join(""),
  setUp(view) {
    for (const [name] of LISTS) view.table(name, COLUMNS[name], (row) => row.id);
    view.menu("list", LISTS, shown.ref("list"));
  },
  draw(view) {
    const pick = chosen(listed());
    for (const [name] of LISTS) view.show(`${name}_well`, name === shown.list);
    view.tables[shown.list].show(pick ? ROWS[shown.list](pick) : []);
    if (!pick) return view.card("shop", { title: "No shop read yet", status: state.busy ? state.step : state.note || emptyOwner(), tone: INK.amber, buttons: [readButton()].filter(Boolean) });
    const stock = stockOf(pick.room.chests);
    const busy = pick.id === here() && (state.busy ? state.step : state.note);
    const remove = async () => (await ext.ui.confirm(`Forget the sales of ${pick.name}?`)) && forget(pick.id);
    view.card("shop", {
      title: pick.name,
      from: busy || (pick.room.read ? `Sales read ${readOf(pick.room.read)}${pick.room.whole ? "" : ", not all"}` : "Sales not read yet"),
      status: `${creditsOf(pick.credits)} earned`,
      counts: soldOf(pick),
      line: `In stock: ${number(stock.furni)} furni${stock.coins ? `, ${creditsOf(stock.coins)}` : ""} in ${count(pick.room.chests.length, "chest")}`,
      buttons: [(pick.id === here() && readButton()) || ["Back", () => view.go("rooms")], ["Forget", remove]],
    });
  },
};

const view = new View({
  id: "shop-ledger",
  title: "Shop ledger",
  sections: [["rooms", "All rooms"], ["room", "Room"]],
  pages,
  head: (page) => (page === "rooms" ? ["All rooms", count(Object.keys(rooms()).length, "room")] : ["Room", chosen(listed())?.name ?? ""]),
  watch: [state, shown, ext.game],
  command: ":shop",
  menu: "Shop ledger",
  onOpen: look,
});
ext.parts = { ...ext.parts, view };
