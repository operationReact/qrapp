import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const page=read("../routes/wallet.jsx"), form=read("../components/wallet/AddMoneyForm.jsx"), root=read("../routes/__root.jsx");
test("money counts as added only when the server says so",()=>{
 assert.match(form,/status === "SUCCESS" \? "added" : "waiting"/);
 for(const s of ["walletVerifyPayment","walletGetTopUp","ondismiss"])assert.ok(form.includes(s));
});
test("wallet has compact support and policies instead of a corporate footer",()=>{
 assert.ok(root.includes("FOOTER_PAGES.has(location.pathname) && <SiteFooter")&&!/FOOTER_PAGES = .*wallet/.test(root));
 for(const link of ["/support/new","/privacy-policy","/terms-and-conditions","/refund-cancellation-policy","/grievance-redressal","/fssai-information"])assert.ok(page.includes(link));
});
