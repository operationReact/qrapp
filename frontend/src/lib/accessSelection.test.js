import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const route=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../styles/auth-login.css",import.meta.url),"utf8");
const view=route.slice(route.indexOf("if (!selectedPortal) {"),route.indexOf('className="auth-login-page"'));
const accessCss=css.slice(css.indexOf("/* Access selection:"));
test("access picker retains all three portal actions and customer priority",()=>{
 assert.match(view,/choosePortal\("customer"\)/);
 assert.match(view,/portal: "partner"/);
 assert.match(view,/portal: "vendor"/);
 assert.ok(view.indexOf("bb-access-customer")<view.indexOf("bb-access-business-row"));
 assert.doesNotMatch(view,/Supplier Vendor/);
});
test("access screen uses a single dedicated food composition, not circular banner crops",()=>{
 assert.match(view,/<h1 id="bb-access-title">/);
 assert.match(view,/<img src="\/access-food.webp" alt=""/);
 assert.doesNotMatch(view,/bb-access-food|login-banner/);
 assert.doesNotMatch(accessCss,/bb-access-food|login-banner|bb-access-art-arch/);
 const asset=readFileSync(new URL("../../public/access-food.webp",import.meta.url));
 assert.equal(asset.length,5788);
 assert.equal(asset.subarray(0,4).toString(),"RIFF");
 assert.equal(createHash("sha1").update("blob "+asset.length+"\0").update(asset).digest("hex"),"bdf8fd45b03f55d145ca7c8945354c1156c3c53f");
 assert.match(accessCss,/\.bb-access-hero\{display:grid;grid-template-columns:minmax\(0,1\.27fr\) minmax\(0,1fr\)/);
 assert.doesNotMatch(accessCss,/\.bb-access-art\{[^}]*position:absolute/);
 assert.match(accessCss,/prefers-reduced-motion:reduce/);
 assert.match(accessCss,/min-width:900px/);
 assert.match(accessCss,/max-width:350px/);
});

test("access picker displays the requested login labels",()=>{
 assert.match(view,/<strong>Customer Login<\/strong>/);
 assert.match(view,/portal: "partner", title: "Partner Login"/);
 assert.match(view,/portal: "vendor", title: "Vendor Login"/);
});
