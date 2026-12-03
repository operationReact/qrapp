import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const route=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../styles/auth-login.css",import.meta.url),"utf8");
const view=route.slice(route.indexOf("if (!selectedPortal) {"),route.indexOf('className="auth-login-page bb-role-login"'));
const premiumCss=css.slice(css.indexOf("/* Premium account chooser:"));
test("access picker retains all three portal actions and customer priority",()=>{
 assert.match(view,/choosePortal\("customer"\)/);
 assert.match(view,/portal: "partner", title: "Partner Login"/);
 assert.match(view,/portal: "vendor", title: "Vendor Login"/);
 assert.match(view,/<strong>Customer Login<\/strong>/);
 assert.ok(view.indexOf("bb-access-customer")<view.indexOf("bb-access-business-row"));
 assert.match(view,/onClick=\{\(\) => choosePortal\(portal\)\}/);
});
test("premium chooser preserves original food artwork and integrates it into the hero",()=>{
 assert.match(view,/<h1 id="bb-access-title">/);
 assert.match(view,/<img src="\/access-food-refined.webp" alt=""/);
 const asset=readFileSync(new URL("../../public/access-food-refined.webp",import.meta.url));
 assert.equal(asset.length,9382);
 assert.equal(asset.subarray(0,4).toString(),"RIFF");
 assert.equal(createHash("sha1").update("blob "+asset.length+"\0").update(asset).digest("hex"),"cbea9fc7c9683f4cf6a4ba494d5e4745fcbfc780");
 assert.match(premiumCss,/\.bb-access-premium \.bb-access-hero \{[^}]*background: #1c1c20/);
 assert.match(premiumCss,/\.bb-access-premium \.bb-access-art img \{[^}]*object-fit: cover/);
 assert.match(premiumCss,/\.bb-access-premium \.bb-access-hero::after \{[^}]*linear-gradient/);
});
test("customer action is prominent and business cards are secondary",()=>{
 assert.match(view,/bb-access-page bb-access-premium/);
 assert.match(premiumCss,/--bb-brand-red: #ff2438/);
 assert.match(premiumCss,/\.bb-access-premium \.bb-access-customer \{[^}]*color: #fff;[^}]*background: #e51d31/);
 assert.match(premiumCss,/\.bb-access-premium \.bb-access-business \{[^}]*grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/);
 assert.doesNotMatch(premiumCss,/#c51e30|#861c30|#791b2c/);
 assert.match(view,/<BookOpen size=/);
 assert.match(view,/<Clock3 size=/);
 assert.match(view,/<CheckCircle2 size=/);
 assert.match(premiumCss,/max-width:350px/);
 assert.match(premiumCss,/min-width:900px/);
});
