import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMrpPhotoUrl } from "./mrpPhotoImport.js";
const route=readFileSync(new URL("../routes/admin/(menu)/mrp-product.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../styles/mrp-product-premium.css",import.meta.url),"utf8");
test("compact form keeps all original attributes and actions",()=>{
 for(const token of ["variantIdentity","categoryName","isVeg","description","costPrice","initialStock","lowStockThreshold","stockQuantity","assignSimilar","reuseImage","ProductAiStudio","ProductManageDrawer","grid-cols-2","MrpPhotoPicker"]) assert.ok(route.includes(token),token);
 assert.ok(route.includes("formatMargin(product)"));
 assert.ok(route.includes("mrp-filter-options"));
 assert.ok(css.includes("height:100dvh"));
});
test("image import only allows public HTTPS addresses",()=>{
 assert.equal(parseMrpPhotoUrl("https://images.example.com/photo.png").hostname,"images.example.com");
 for(const v of ["http://example.com/x","https://user:pass@example.com/x","https://127.0.0.1/x","https://localhost/x","https://test.internal/x","https://example.com:8080/x"]) assert.throws(()=>parseMrpPhotoUrl(v));
});

test("inventory settings use narrow payloads and never resend pricing",()=>{
 assert.match(route,/updateCatalogLocationSettings\(id, locationId, payload\)/);
 assert.match(route,/payload: \{ visible: !assignment.visible \}/);
 assert.match(route,/payload: \{ lowStockThreshold: Number\(/);
 assert.doesNotMatch(route,/error\?\.response\?\.data\?\.message/);
 assert.match(route,/role="switch" aria-checked/);
});
test("inventory actions are progressive and product edits do not overwrite stock",()=>{
 for(const key of ["count","alert","history","ADD_STOCK","REDUCE_STOCK"])assert.ok(route.includes('inventoryAction==="'+key+'"'),key);
 assert.match(route,/availableQuantity: _availableQuantity/);
 assert.match(route,/visible: editingProduct.assignment.visible/);
 assert.match(route,/getCatalogHistory\(product.id,locationId\)/);
});
test("image studio reveals preview only after generation and retains explicit approval",()=>{
 assert.match(route,/generating\|\|regenerating\|\|session\?\.generatedUrl\|\|session\?\.error/);
 assert.match(route,/capture="environment"/);
 assert.match(route,/Approve & publish/);
 assert.match(route,/Nothing is published until approval/);
});

test("dedicated retail category studio preserves category management and preview approval",()=>{
 const component=readFileSync(new URL("../components/admin/ProductCategoryImages.jsx",import.meta.url),"utf8");
 const page=readFileSync(new URL("../routes/admin/(menu)/mrp-categories.jsx",import.meta.url),"utf8");
 for(const token of ["createMrpProductCategory","renameMrpProductCategory","deleteMrpProductCategory","uploadCategoryImage","reuseCategoryImage","setMrpProductCategoryVideo","generateCategoryImage","applyGeneratedCategoryImage","home-product-category-images","Use artwork"]) assert.ok(component.includes(token),token);
 assert.match(route,/to="\/admin\/mrp-categories"/);
 assert.match(page,/RoleGuard roles=\{\[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER\]\}/);
 assert.match(component,/applyGeneratedCategoryImage\(preview.id, locationId, preview.url\)/);
});
