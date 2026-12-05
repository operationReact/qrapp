import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sheet = readFileSync(new URL("../components/admin/MissingImagesSheet.jsx", import.meta.url), "utf8");
test("image workspace uses full-width mobile layout and readable names", () => {
  assert.ok(sheet.includes("data-[side=right]:w-full!"));
  assert.ok(sheet.includes('className="bb-image-name">{item.name}'));
});
test("image-only file upload does not resend product attributes", () => {
  const body = sheet.slice(sheet.indexOf("function handleSaveUpload()"), sheet.indexOf("function handleModeSwitch"));
  assert.ok(body.includes('fd.append("image", imageFile)'));
  for (const key of ["available","price","name","estimatedCost","isVeg"]) assert.ok(!body.includes('fd.append("'+key+'"'));
});
test("media operations and progress tracking remain available", () => {
  for (const action of ["handleDrop", "validExternalImageUrl", "generateMutation.mutate", "saveAiMutation.mutate", "applyGeneratedImage", "additionalPrompt", "cleanupPreview", "fixedCount + remaining.length", "brokenImageIds?.has"]) assert.ok(sheet.includes(action), action);
});
