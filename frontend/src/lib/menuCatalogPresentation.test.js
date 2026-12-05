import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const route = read("../routes/admin/(menu)/menu.jsx");
const card = read("../components/admin/AdminMenuItem.jsx");
const editor = read("../components/MenuItemEditModal.jsx");
test("premium catalog preserves every existing operational entry point", () => {
  for (const hook of ["setBulkCostOpen(true)", "setMissingImagesOpen(true)", "generateMissingImagesMutation.mutate()", "setCategoriesModalOpen(true)", "setBulkUploadOpen(true)", 'setToolsView("trash")', "restoreMutation.mutate(item.id)", "setFilterSheetOpen(true)", "setEditingItem(item)", "onChange={setActiveCategoryId}"]) assert.ok(route.includes(hook), hook);
});
test("product card retains edits, cost, quick attributes and archive/delete", () => {
  for (const hook of ["onEdit(item)", "openCostEditor", "available: !isActive", "recommended: !item.recommended", "isVeg: !veg", "available: false", "setDeleteDialogOpen(true)", "onSetCost(item, val)"]) assert.ok(card.includes(hook), hook);
  assert.ok(card.includes("Quality <strong>{qualityScore}"));
});
test("editor retains all fields, classification and media actions", () => {
  for (const field of ["name", "price", "estimatedCost", "description", "imageUrl", "available", "recommended", "isVeg"]) assert.ok(editor.includes('handleChange("'+field+'")'), field);
  for (const control of ["createCategoryMutation", "createTagMutation", "ClassificationSection", "handleFileChange", "generateAiOptionsMutation", "selectAiImage", "buildMenuEditPayload"]) assert.ok(editor.includes(control), control);
});
