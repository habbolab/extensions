const ext = oc.extension();
const { turn, stop, stayWhile } = ext.parts ?? {};

// The room you are in. From the moment another one is asked for, what is sent can arrive in either of them.
const names = new Map();
const visitors = new Set();
let visit = 0;
const moved = () => {
  visit++;
  stop?.();
  for (const visitor of visitors) visitor();
};
ext.packets.intercept("out", "OpenFlatConnection", moved);
ext.packets.intercept("in", ["RoomReady", "CloseConnection"], moved);
ext.packets.intercept("in", "GetGuestRoomResult", ({ values }) => {
  if (!values.data?.flatId) return;
  names.set(values.data.flatId, values.data.roomName);
  for (const visitor of visitors) visitor(true);
});
const roomId = () => ext.game.room?.id ?? 0;
const roomName = () => names.get(roomId()) || (roomId() ? `Room ${roomId()}` : "No room");
const rights = () => (ext.game.room?.controllerLevel ?? 0) > 0 || Boolean(ext.game.room?.isOwner);
// Runs with true when only the name became known.
const onVisit = (run) => visitors.add(ext.guard(run, "going into a room"));
// From here on, everything a task sends is for this visit of this room only.
const stay = () => {
  const [at, id] = [visit, roomId()];
  if (!id) throw new Error("Go into a room first");
  stayWhile(() => visit === at && roomId() === id);
};

// Your own furni that is not in a room: [{ id, type, wall, category, state }]
async function readInventory() {
  await turn("other");
  return new Promise((done, failed) => {
    const found = [];
    const seen = new Set();
    const finish = (error) => {
      off();
      late();
      if (error) failed(error);
      else done(found);
    };
    const off = ext.packets.intercept("in", "FurniList", ({ values }) => {
      if (seen.has(values.fragmentNo)) return;
      seen.add(values.fragmentNo);
      for (const item of values.furniFragment?.getValues?.() ?? [])
        if (!item.isRented) found.push({ id: item.itemId, type: item.itemTypeId, wall: item.itemType === "I", category: item.category, state: String(item.stuffData?.getLegacyString?.() ?? "") });
      if (seen.size >= values.totalFragments) finish();
    });
    const late = ext.setTimeout(() => finish(new Error("Your inventory did not come")), 15_000);
    oc.send(ext.game.room ? "RequestFurniInventory" : "RequestFurniInventoryWhenNotInRoom");
  });
}

ext.parts = { ...ext.parts, roomId, roomName, rights, onVisit, stay, readInventory };
