import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const route = read("../routes/admin/(menu)/menu.jsx");
const card = read("../components/admin/AdminMenuItem.jsx");
const editor = read("../components/MenuItemEditModal.jsx");
test("premium catalog preserves every existing operational entry point", () => {
  for (const hook of ["setBulkCostOpen(true)", "setMissingImagesOpen(true)", "MenuImageBatchPanel compact", "setFilterSheetOpen(true)", "setEditingItem(item)", "onChange={setActiveCategoryId}"]) assert.ok(route.includes(hook), hook);
});
test("menu tools live on their own Menu management pages", () => {
  const nav = read("./adminNavigation.js");
  const pages = {
    "menu-categories": ["<CategoriesManageModal asPage", 'view="active"'],
    "menu-bulk-upload": ["<BulkMenuUploadModal", "asPage"],
    "menu-image-studio": ["<MissingImagesSheet asPage"],
    "menu-trash": ["<CategoriesManageModal asPage", 'view="trash"'],
  };
  for (const [slug, hooks] of Object.entries(pages)) {
    assert.ok(nav.includes(`"/admin/${slug}"`), `nav entry ${slug}`);
    const page = read(`../routes/admin/(menu)/${slug}.jsx`);
    for (const hook of hooks) assert.ok(page.includes(hook), `${slug}: ${hook}`);
  }
  const categories = read("../components/admin/CategoriesManageModal.jsx");
  for (const hook of ["restoreItemMutation.mutate(item.id)", "restoreMutation.mutate(cat.id)"]) assert.ok(categories.includes(hook), hook);
  assert.ok(!route.includes("Menu Tools"), "Tools sheet removed from Menu Items");
});
test("product card retains edits, cost, quick attributes and archive/delete", () => {
  for (const hook of ["onEdit(item)", "openCostEditor", "available: !isActive", "recommended: !item.recommended", "isVeg: !veg", "available: false", "setDeleteDialogOpen(true)", "onSetCost(item, val)"]) assert.ok(card.includes(hook), hook);
  assert.ok(card.includes("<strong>{qualityScore}</strong>"));
});
test("editor retains all fields, classification and media actions", () => {
  for (const field of ["name", "price", "estimatedCost", "description", "imageUrl", "available", "recommended", "isVeg"]) assert.ok(editor.includes('handleChange("'+field+'")'), field);
  for (const control of ["createCategoryMutation", "createTagMutation", "ClassificationSection", "handleFileChange", "generateAiOptionsMutation", "selectAiImage", "buildMenuEditPayload"]) assert.ok(editor.includes(control), control);
});
