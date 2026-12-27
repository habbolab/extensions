import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fake.mjs";

const shown = (values) => {
  const sessionDataManager = { getProductData: () => ({ name: "" }), getFloorItemDataByName: (name) => (name === "throne" ? { localizedName: "Throne" } : null), getWallItemDataByName: () => null };
  const { wraps } = load("admin-mode/admin.js", { game: { engine: { sessionDataManager }, room: { item: () => null } } });
  const field = {};
  const view = { _data: { id: 1, classId: 2, stuffData: values && { getValue: (key) => values[key] ?? null } }, _border: { findChildByName: (name) => (name === "furni_details_text" ? field : null) } };
  wraps.get("InfoStandFurniView.showAdFurnitureDetails").call(view, () => {});
  return field.caption.split("\n").slice(1);
};

test("a gift shows what the hotel sent with it, and no more", () => {
  assert.deepEqual([...shown({ PRODUCT_CODE: "throne", PURCHASER_NAME: "Noor", MESSAGE: " Hi " })], ["gift Throne (throne)", "from Noor", '"Hi"']);
  assert.deepEqual([...shown({ PRODUCT_CODE: "230" })], ["gift 230"]);
  assert.deepEqual([...shown({ state: "1" })], []);
  assert.deepEqual([...shown(null)], []);
});
