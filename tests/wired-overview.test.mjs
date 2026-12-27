import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const FILES = ["core", "room", "wired", "stacks", "read"].map((name) => `wired-overview/${name}.js`);
const start = () => {
  const loaded = load(FILES, { game: { room: { id: 1, isOwner: true, furni: [] } } });
  Object.assign(loaded.ext.parts.room, { id: 1, complete: true, map: "0", door: {} });
  return { ...loaded, parts: loaded.ext.parts };
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const stack = (parts, boxes) => plain(parts.stackUp(boxes.map(([name, z], at) => ({ id: at + 1, name, x: 1, y: 1, z }))))[0];
const names = (boxes) => boxes.map(({ name }) => name.replace("wf_", ""));
const apply = (boxes, steps) => {
  const now = new Map(boxes.map((box) => [box.id, box.z]));
  const seen = [];
  for (const { id, from, to } of steps) {
    assert.equal(now.get(id), from);
    now.set(id, to);
    seen.push(new Map(now));
  }
  return { seen, end: [...boxes].sort((a, b) => now.get(a.id) - now.get(b.id)), heights: [...now.values()].sort((a, b) => a - b) };
};

test("effects and the add-ons that go with them keep their order", () => {
  const { parts } = start();
  const { boxes } = stack(parts, [
    ["wf_act_show_message", 0], ["wf_xtra_exec_in_order", 0.65], ["wf_act_give_var", 1.02], ["wf_xtra_or_eval", 1.67], ["wf_xtra_text_output_username", 2.04],
    ["wf_cnd_has_var", 2.41], ["wf_xtra_filter_users", 3.06], ["wf_slc_users_area", 3.43], ["wf_trg_enter_room", 4.43], ["wf_var_user", 5], ["wf_xtra_var_text_connector", 5.5],
  ]);
  const { steps, why } = parts.planOf({ boxes });
  assert.equal(why, "");
  assert.deepEqual(names(apply(boxes, steps).end), [
    "trg_enter_room", "xtra_filter_users", "slc_users_area", "cnd_has_var", "xtra_or_eval", "act_show_message", "xtra_exec_in_order", "act_give_var", "xtra_text_output_username", "var_user", "xtra_var_text_connector",
  ]);
  assert.deepEqual(apply(boxes, steps).heights, boxes.map(({ z }) => z));
});

test("boxes of one group stay in order at every step, in any stack", () => {
  const { parts } = start();
  const kinds = ["wf_trg_a", "wf_act_a", "wf_act_b", "wf_cnd_a", "wf_slc_a", "wf_xtra_text_a", "wf_xtra_or_eval", "wf_var_a", "wf_xtra_new_one"];
  let seed = 7;
  const random = (most) => (seed = (seed * 16807) % 2147483647) % most;
  for (let round = 0; round < 400; round++) {
    let z = 0;
    const { boxes } = stack(parts, Array.from({ length: 2 + random(12) }, () => [kinds[random(kinds.length)], (z += 1 + random(70)) / 100]));
    const { steps } = parts.planOf({ boxes });
    const { seen, end, heights } = apply(boxes, steps);
    for (const now of seen) for (const a of boxes) for (const b of boxes) if (a.at === b.at && a.z < b.z) assert.ok(now.get(a.id) < now.get(b.id));
    assert.deepEqual(heights, boxes.map((box) => box.z));
    assert.deepEqual(end.map(({ at }) => at), boxes.map(({ at }) => at).sort((a, b) => a - b));
  }
});

test("a stack with two boxes of a kind at one height is left alone, and a box that moves gets past it", () => {
  const { parts } = start();
  const tied = stack(parts, [["wf_act_a", 0], ["wf_act_b", 0], ["wf_trg_a", 0.65]]);
  assert.equal(parts.planOf(tied).steps.length, 0);
  assert.equal(parts.planOf(tied).why, "Boxes at one height");
  assert.equal(parts.planOf(stack(parts, [["wf_trg_a", 0], ["wf_act_a", 0], ["wf_act_b", 0]])).why, "");
  const [a, b, c] = tied.boxes;
  assert.deepEqual(apply(tied.boxes, parts.stepsTo(tied.boxes, [b, a, c])).end.map(({ id }) => id), [b.id, a.id, c.id]);
});

test("nothing is moved without a yes, or in another room than it was asked in", async () => {
  const { parts, sent, ext } = start();
  const fill = () => ["wf_act_a", "wf_trg_a"].forEach((name, at) => parts.room.floor.set(at + 1, { id: at + 1, name, x: 1, y: 1, z: at }));
  fill();
  const moves = () => sent.filter(([name]) => name === "WiredSetObjectVariableValue").length;
  let asked = "";
  ext.ui.confirm = async (text) => ((asked = text), false);
  await parts.sortAll();
  assert.equal(asked, "Move 2 boxes in 1 stack in Room 1?");
  assert.equal(moves(), 0);
  ext.ui.confirm = async () => ((parts.room.id = 2), true);
  await assert.rejects(parts.sortAll(), /another room/);
  assert.equal(moves(), 0);
});

test("a list as text has the tile, the height and what was read", () => {
  const { parts } = start();
  parts.read.set(1, { id: 1, name: "wf_act_show_message", text: "Hello\nyou", vars: ["0"], items: [4, 5], items2: [], delay: 3 });
  const text = parts.asText([stack(parts, [["wf_act_show_message", 0.65]])]);
  assert.equal(text, "Tile 1, 1\n  0.65\tEffect\twf_act_show_message\tHello you, 2 furni, after 1.5 s");
});
