import test from "node:test";
import assert from "node:assert/strict";
import { buildMenuEditPayload } from "./menuEditPayload.js";

const form = { name: " Dosa ", price: "49.50", categoryId: 2, description: " Fresh ",
  available: false, recommended: true, tagId: 3, isVeg: true, estimatedCost: "20.25",
  imageUrl: "https://example.com/dosa.png", imageFile: null };

test("multipart retains all editable fields, including false availability and decimal cost", () => {
  const file = new Blob(["photo"], { type: "image/png" });
  const data = buildMenuEditPayload({ ...form, imageFile: file }, "https://example.com/old-ai.png");
  const json = buildMenuEditPayload(form);
  for (const [key, value] of Object.entries(json)) {
    if (key !== "imageUrl") assert.equal(data.get(key), String(value));
  }
  assert.equal(data.get("image").type, "image/png");
  assert.equal(data.has("imageUrl"), false);
});

test("blank cost explicitly clears in both transports; zero cost is retained", () => {
  assert.equal(buildMenuEditPayload({ ...form, estimatedCost: "" }).estimatedCost, null);
  assert.equal(buildMenuEditPayload({ ...form, estimatedCost: "", imageFile: new Blob(["photo"]) }).get("estimatedCost"), "");
  assert.equal(buildMenuEditPayload({ ...form, estimatedCost: "0" }).estimatedCost, 0);
});

test("clearing an external image is not silently replaced by previous URL", () => {
  assert.equal(buildMenuEditPayload({ ...form, imageUrl: "" }).imageUrl, "");
  assert.equal(buildMenuEditPayload(form, "https://example.com/ai.png").imageUrl, "https://example.com/ai.png");
});

test("ordering availability is persisted through JSON and multipart",()=>{const f={...form,orderingAvailability:"BOTH"};assert.equal(buildMenuEditPayload(f).orderingAvailability,"BOTH");assert.equal(buildMenuEditPayload({...f,imageFile:new Blob(["photo"])}).get("orderingAvailability"),"BOTH");});
