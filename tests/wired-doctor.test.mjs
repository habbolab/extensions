import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const loaded = load([]);
loaded.ext.parts = { sizeOf: () => [1, 1], titleOf: (name) => name, kindOf: (name) => /^wf_/.test(name) };
loaded.run("wired-doctor/checks.js");
const run = loaded.ext.parts;

const box = (name, kind, more = {}) => ({ id: more.id ?? 1, name, kind, ints: [], text: "", items: [], items2: [], vars: [], furniFrom: [], usersFrom: [], ...more });
const chair = { id: 50, name: "chair", x: 4, y: 4, z: 0, dir: 2, state: "0" };
const room = (users = []) => ({ floor: new Map([[50, chair]]), wall: new Map(), users, owner: true, now: 0 });
const texts = (stack, users, extra = {}) => Array.from(run.check({ stack, room: room(users), ...extra }), ({ level, text }) => `${level}: ${text}`);
const trigger = box("wf_trg_periodically", "trigger");
const effect = box("wf_act_show_message", "effect");

test("a stack without effect or with an empty pick can not work", () => {
  assert.deepEqual(texts([trigger]), ["stops: No effect in this stack"]);
  assert.deepEqual(texts([trigger, box("wf_act_toggle_state", "effect", { furniFrom: [100] })]), ["stops: No furni is picked"]);
  assert.deepEqual(texts([trigger, box("wf_act_toggle_state", "effect", { furniFrom: [0] })]), []);
});

test("a condition is only false when the room says so", () => {
  const empty = box("wf_cnd_furnis_hv_avtrs", "condition", { furniFrom: [100], items: [50] });
  assert.deepEqual(texts([trigger, empty, effect], []), ["false: Nobody is on the picked furni"]);
  assert.deepEqual(texts([trigger, empty, effect], [{ kind: "user", x: 4, y: 4 }]), []);
  const other = box("wf_cnd_furnis_hv_avtrs", "condition", { furniFrom: [0] });
  assert.deepEqual(texts([trigger, other, effect], []), []);
});

test("variables are only judged when they were read", () => {
  const has = box("wf_cnd_has_var", "condition", { furniFrom: [100], items: [50], vars: ["7"], ints: [0] });
  assert.deepEqual(texts([trigger, has, effect]), []);
  assert.deepEqual(texts([trigger, has, effect], [], { values: new Map([[50, {}]]) }), ["false: No picked furni has the variable"]);
  assert.deepEqual(texts([trigger, { ...has, ints: [1] }, effect], [], { values: new Map([[50, {}]]) }), []);
});

test("a signal nobody sends is only certain when every sender was read", () => {
  const receive = box("wf_trg_recv_signal", "trigger", { furniFrom: [100], items: [50] });
  assert.deepEqual(texts([receive, effect]), ["note: No sender found for its antenna"]);
  assert.deepEqual(texts([receive, effect], [], { others: { boxes: [], all: true } }), ["stops: Nothing sends to its antenna"]);
});
