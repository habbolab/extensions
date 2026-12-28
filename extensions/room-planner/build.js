const ext = oc.extension();
const { draft, planState, show, release, unseen, built, stock: inventoryRead, readStock, askPrices, offerOf, tally, totals, costText, work, run, tick, problem, sleep, gate, stay, rights, roomId, roomName, visitNow, Placer, inventory, send, ask, titleOf, nameOf } = ext.parts;

const BETWEEN = 600;
const REPLIES = ["PurchaseOK", "PurchaseError", "PurchaseNotAllowed", "NotEnoughBalance"];

const keyOf = ({ name, wall }) => `${wall ? "w" : "f"} ${name}`;
const shopping = (stock, items = [...draft]) => tally(items, (kind) => stock?.[kind.key]?.length ?? 0, offerOf);

// One purchase, never sent twice. Gives the inventory ids it brought.
async function buy(item, offer) {
  await sleep(BETWEEN);
  const arrival = ext.packets.waitFor("in", "FurniListAddOrUpdate", { timeout: 8000 }).catch(() => null);
  const reply = ext.packets.waitFor("in", REPLIES, { timeout: 10_000 }).catch(() => null);
  await send("other", "PurchaseFromCatalog", offer.pageId, offer.offerId, "", 1);
  const answer = await reply;
  if (!answer) throw new Error("The hotel did not answer the purchase");
  if (answer.name === "NotEnoughBalance") throw new Error("Not enough credits or points");
  if (answer.name !== "PurchaseOK") throw new Error("The hotel refused the purchase");
  const furni = (await arrival)?.values.getFurni?.() ?? [];
  return furni.filter((each) => (each.itemType === "I") === item.wall && nameOf(each.itemTypeId, item.wall) === item.name).map((each) => each.itemId);
}

async function place(placer, item, id) {
  const shelf = item.wall ? inventory.wall : inventory.floor;
  shelf.set(item.name, [{ id, state: "", full: false }]);
  const target = item.wall ? { name: item.name, at: item.at, state: "" } : { name: item.name, x: item.x, y: item.y, dir: item.dir };
  return item.wall ? placer.wall(target, ["own"]) : placer.floor(target, ["own"]);
}

let preparing = false;
// Asks first what it will cost and whether to go on, then buys what is missing and places the plan.
async function buildPlan() {
  if (work.busy || preparing) return;
  preparing = true;
  try {
    release();
    if (!roomId()) throw new Error("Go into a room first");
    if (!rights()) throw new Error("You have no rights in this room");
    if (planState.room !== roomId()) throw new Error("Show the plan in this room first");
    const [id, visit] = [roomId(), visitNow()];
    // What is put down or taken away from here on is not part of what is agreed to.
    const items = [...draft];
    if (roomName() === `Room ${id}`) await ask("other", "GetGuestRoom", [id, 0, 0], "GetGuestRoomResult", { tries: 1 }).catch(() => null);
    const stock = await readStock();
    await askPrices(items, true);
    const rows = shopping(stock, items);
    const sum = totals(rows);
    const count = sum.have + sum.buy;
    if (sum.unknown) throw new Error("Not every price is known");
    if (!count) throw new Error("There is nothing you have or can buy");
    const buying = sum.buy ? `Buy ${sum.buy} of them for ${costText(sum.cost)}.` : "Nothing to buy, 0 credits.";
    const left = sum.unsold ? ` ${sum.unsold} not sold, left out.` : "";
    if (!(await ext.ui.confirm(`Place ${count} furni in ${roomName()}? ${buying}${left}`, { yes: sum.buy ? "Buy and build" : "Build" }))) return;
    if (visitNow() !== visit || roomId() !== id) throw new Error("You went to another room");
    if (!rights()) throw new Error("You have no rights in this room");
    release();
    await build(items, rows, stock, count);
  } finally {
    preparing = false;
  }
}

async function build(items, rows, stock, count) {
  const have = new Map(rows.map((row) => [row.key, [...(stock[row.key] ?? [])]]));
  // Never more purchases than were agreed to.
  const packs = new Map(rows.map((row) => [row.key, row.packs]));
  const offers = new Map(rows.map((row) => [row.key, row.offer]));
  await run("Building", ["Furni"], async (step) => {
    stay();
    await step("Furni", count);
    const placer = new Placer();
    let refused = false;
    // Other prices than the ones that were agreed to: nothing more is bought.
    const off = ext.packets.intercept("in", "CatalogPublished", () => (refused = true));
    try {
      for (const item of items.filter((each) => draft.toArray().includes(each))) {
        await gate();
        const key = keyOf(item);
        const pool = have.get(key) ?? [];
        // After a refusal nothing more is bought, only what you have is still placed.
        if (!pool.length && packs.get(key) && !refused) {
          const got = await buy(item, offers.get(key));
          packs.set(key, packs.get(key) - 1);
          if (!got.length) got.push(...((await readStock())[key] ?? []));
          if (!got.length) throw new Error("It was bought but is not in your inventory");
          pool.push(...got);
          await gate();
        }
        const id = pool.shift();
        if (id === undefined) continue;
        unseen(item.id);
        const { id: done, why } = await place(placer, item, id);
        if (done) built(item);
        else {
          refused = true;
          problem(titleOf(item.name, item.wall), why);
          show();
        }
        tick();
      }
    } finally {
      off();
      placer.close();
      // What you have is something else now.
      inventoryRead.items = null;
    }
  });
}

ext.parts = { ...ext.parts, buildPlan, shopping };
