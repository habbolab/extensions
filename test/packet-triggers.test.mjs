import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const load = (rules) => {
  const sent = [];
  let listener = null;
  const storage = new Map([['rules', rules]]);
  const ext = {
    storage: { get: (key, fallback) => storage.get(key) ?? fallback, set: (key, value) => storage.set(key, value) },
    state: (initial) => ({ ...initial, ref: () => ({ get() {}, set() {} }) }),
    packets: {
      intercept: (direction, filter, fn) => (listener = fn),
      send: (text) => sent.push(['send', text]) || true,
      inject: (text) => sent.push(['inject', text]) || true,
      plain: (value) => JSON.parse(JSON.stringify(value)),
    },
    game: { me: { index: 7 } },
    listen() {},
    setTimeout: (fn) => fn(),
    fail(error) {
      throw error;
    },
    ui: { window: () => ({ open() {} }), command() {}, menu() {}, toast() {} },
  };
  const context = { oc: { extension: () => ext, Packet: class { toExpression() { return ''; } } }, window: {}, document: {}, Date, Math, Number, String, JSON };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../extensions/packet-triggers/packet-triggers.js', import.meta.url), 'utf8'), context);
  return { sent, fire: (message) => listener(message) };
};

const rule = (when, then) => ({ id: 1, on: true, when, contains: '', then, delay: 0, count: 0 });
const chat = (userId, text) => ({ direction: 'in', name: 'Chat', id: 1, packet: { bytes: new Uint8Array() }, parts: [['i', userId], ['s', text]], values: { userId, text } });

test('values of the packet that set a rule off fill in $1, $2 and $name', () => {
  const { sent, fire } = load([rule('in:Chat', '{out:Whisper}{s:"$2 / $text / $missing"}{i:$1}')]);
  fire(chat(3, 'hello'));
  assert.deepEqual(sent, [['send', '{out:Whisper}{s:"hello / hello / $missing"}{i:3}']]);
});

test('a rule that sends {in: puts the packet into the client', () => {
  const { sent, fire } = load([rule('in:Chat', '{in:Ping}')]);
  fire(chat(3, 'hi'));
  assert.deepEqual(sent, [['inject', '{in:Ping}']]);
});

test('your own chat coming back from the hotel does not set off rules', () => {
  const { sent, fire } = load([rule('in:Chat', '{out:Chat}{s:"echo"}{i:0}{i:-1}')]);
  fire(chat(7, 'echo'));
  assert.deepEqual(sent, []);
});
