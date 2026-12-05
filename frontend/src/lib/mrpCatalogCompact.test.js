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
