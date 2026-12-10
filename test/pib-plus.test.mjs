import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

class Vector3d {
  constructor(x = 0, y = 0, z = 0) {
    Object.assign(this, { x, y, z });
  }
}
class MouseEvent {}
class TileEvent extends MouseEvent {
  constructor(tileX, tileY, tileZ = 0) {
    super();
    Object.assign(this, { tileX, tileY, tileZ });
  }
}
class Geometry {
  scale = 64;
  getTileHeight() {
    return 0;
  }
  getOldLocation(e, t) {
    const half = this.scale / 2;
    if (t === 90) {
      const r = Math.floor(e.x - 0.5);
      const a = Math.floor(e.y + 0.5);
      const s = half - (e.y - a + 0.5) * half;
      return [r, a, s, (this.getTileHeight(r, a) - e.z) * half + (half - s) / 2, 'l'];
    }
    const r = Math.floor(e.x + 0.5);
    const a = Math.floor(e.y - 0.5);
    const s = (e.x + 0.5 - r) * half;
    return [r, a, s, (this.getTileHeight(r, a) - e.z) * half + s / 2, 'r'];
  }
  getLocation(x, y, lx, ly, side) {
    const half = this.scale / 2;
    if (side === 'r') return new Vector3d(x + lx / half - 0.5, y + 0.5, this.getTileHeight(x, y) - (ly - lx / 2) / half);
    return new Vector3d(x + 0.5, y + (half - lx) / half - 0.5, this.getTileHeight(x, y) - (ly - (half - lx) / 2) / half);
  }
}

const screen = (p) => [(p.x - p.y) * 32, (p.x + p.y) * 16 - p.z * 32];

const load = () => {
  const classes = {
    Vector3d,
    RoomObjectMouseEvent: MouseEvent,
    RoomObjectTileMouseEvent: TileEvent,
    RoomObjectCategoryEnum: { OBJECT_CATEGORY_WALLITEM: 20 },
    RoomObjectEventHandler: class {
      native = 0;
      handleObjectMove() {
        this.native++;
      }
      handleObjectPlace() {
        this.native++;
      }
      resetSelectedObjectData() {}
    },
    LegacyWallGeometry: Geometry,
  };
  const keys = [];
  const settings = { on: true };
  const ext = {
    settings,
    wrap: (name, method, replacement) => {
      const target = classes[name].prototype;
      const original = target[method] ?? (() => {});
      target[method] = function (...args) {
        return replacement.call(this, (...a) => original.apply(this, a), ...args);
      };
    },
    listen: (target, type, fn) => keys.push(fn),
    ui: { command() {}, menu() {}, toast() {} },
  };
  const context = { oc: { extension: () => ext, class: (name) => classes[name] }, globalThis: {}, document: {}, Math };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../extensions/pib-plus/pib-plus.js', import.meta.url), 'utf8'), context);
  const model = new Map();
  const item = { location: null, direction: new Vector3d(90), alpha: 0.5, setLocation(v) { this.location = v; }, setDirection(v) { this.direction = v; }, getDirection() { return this.direction; }, getModel: () => ({ getNumber: (key) => model.get(key) }), getModelController: () => ({ setNumber: (key, value) => model.set(key, value) }) };
  const canvas = { _mouseLocation: { x: 0, y: 0 }, _canvasWidth: 800, _canvasHeight: 600 };
  const view = { getPlanePosition: (point) => ({ x: (point.x / 32 + point.y / 16) / 2, y: (point.y / 16 - point.x / 32) / 2 }) };
  const selected = { id: 7, category: 20 };
  const engine = { mover: true, getRoomObject: () => item, getRoomCanvas: () => canvas, getRoomGeometry: () => view, setObjectMoverIconSpriteVisible(on) { this.mover = on; }, updateObjectRoomWindow() {} };
  const handler = new classes.RoomObjectEventHandler();
  Object.assign(handler, { _roomEngine: engine, getSelectedObjectData: () => selected, setObjectAlphaMultiplier: (target, value) => (target.alpha = value) });
  const pointAt = (x, y) => Object.assign(canvas._mouseLocation, { x: screen(new Vector3d(x, y, 0))[0] + 400, y: screen(new Vector3d(x, y, 0))[1] + 300 });
  return { handler, item, model, engine, settings, pointAt, press: (key) => keys.forEach((fn) => fn({ key, preventDefault() {} })), geometry: new Geometry() };
};

test('a wall item follows the cursor anywhere over the floor, fully visible', () => {
  const { handler, item, engine, geometry } = load();
  for (const [x, y] of [[5.2, 7.7], [9.9, 9.6], [1.3, 2.1], [6, 6]]) {
    handler.handleObjectMove(new TileEvent(x, y), 1);
    assert.equal(item.alpha, 1);
    assert.equal(engine.mover, false);
    const [wx, wy, lx, ly, side] = geometry.getOldLocation(item.location, 90);
    assert.equal(side, 'l');
    assert.ok(Math.abs(wx + 0.5 - x) <= 1, `wall line next to the cursor at ${x}`);
    const back = geometry.getLocation(wx, wy, Math.trunc(lx), Math.trunc(ly), side);
    const [a, b] = [screen(new Vector3d(x, y, 0)), screen(back)];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5, `drawn under the cursor at ${x},${y}`);
  }
});

test('R turns the item to the other side, still under the cursor', () => {
  const { handler, item, geometry, press } = load();
  handler.handleObjectMove(new TileEvent(4.4, 8.2), 1);
  press('r');
  assert.equal(item.direction.x, 180);
  const [wx, wy, lx, ly, side] = geometry.getOldLocation(item.location, 180);
  assert.equal(side, 'r');
  const back = geometry.getLocation(wx, wy, Math.trunc(lx), Math.trunc(ly), side);
  const [a, b] = [screen(new Vector3d(4.4, 8.2, 0)), screen(back)];
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5);
});

test('over the black around the room it follows the cursor too, and clicks pass through it', () => {
  const { handler, item, model, geometry, pointAt } = load();
  for (const [x, y] of [[-4.3, 6.2], [14.8, 1.1], [3.5, -6.7], [12.2, 15.4]]) {
    pointAt(x, y);
    handler.handleObjectMove(new MouseEvent(), 1);
    assert.equal(item.alpha, 1);
    const [wx, wy, lx, ly, side] = geometry.getOldLocation(item.location, 90);
    const back = geometry.getLocation(wx, wy, Math.trunc(lx), Math.trunc(ly), side);
    const [a, b] = [screen(new Vector3d(x, y, 0)), screen(back)];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5, `drawn under the cursor at ${x},${y}`);
  }
  assert.equal(model.get('furniture_wired_click_through'), 1);
  handler.resetSelectedObjectData(1);
  assert.equal(model.get('furniture_wired_click_through'), 0);
  assert.equal(handler.native, 0);
});

test('when it is off, or for floor furni, the client does what it always does', () => {
  const { handler, item, settings } = load();
  settings.on = false;
  handler.handleObjectMove(new TileEvent(5, 5), 1);
  settings.on = true;
  handler.getSelectedObjectData = () => ({ id: 3, category: 10 });
  handler.handleObjectMove(new TileEvent(5, 5), 1);
  assert.equal(item.location, null);
  assert.equal(handler.native, 2);
});
