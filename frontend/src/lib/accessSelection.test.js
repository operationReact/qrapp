import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
const route=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../styles/auth-login.css",import.meta.url),"utf8");
const view=route.slice(route.indexOf("if (!selectedPortal) {"),route.indexOf('className="auth-login-page"'));
test("access picker retains all three portal actions and customer priority",()=>{
 assert.match(view,/choosePortal\("customer"\)/);
 assert.match(view,/portal: "partner"/);
 assert.match(view,/portal: "vendor"/);
 assert.ok(view.indexOf("bb-access-customer")<view.indexOf("bb-access-business-row"));
 assert.doesNotMatch(view,/Supplier Vendor/);
});
test("access screen uses live semantic elements and a bundled decorative asset",()=>{
 assert.match(view,/<h1 id="bb-access-title">/);
 assert.match(view,/aria-hidden="true"/);
 assert.match(css,/\.bb-access-food\{[^}]*\/login-banner\.jpg/);
 assert.ok(existsSync(new URL("../../public/login-banner.jpg",import.meta.url)));
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/min-width:900px/);
 assert.match(css,/max-width:350px/);
});
