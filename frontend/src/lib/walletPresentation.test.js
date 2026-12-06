import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const page=read("../routes/wallet.jsx"), form=read("../components/wallet/AddMoneyForm.jsx"), root=read("../routes/__root.jsx"), css=read("../styles/bro-wallet.css");
test("compact wallet uses one live balance summary and four visible filters",()=>{
 for(const s of ["bb-wallet-balance","bb-wallet-summary","bb-wallet-filters","bb-wallet-empty","walletOverviewOptions","walletTransactionsOptions"]) assert.ok(page.includes(s));
 assert.doesNotMatch(page,/coin\.png|CarouselContent|MenuFilter/);
 assert.match(page,/aria-pressed=\{filter===item.key\}/);
 assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(page,/isPlaceholderData/);
});
test("top-up keeps live payment verification and displays selected amount",()=>{
 for(const s of ["walletCreateOrder","walletVerifyPayment","razorpaySignature","rzp.open()","minTopUpAmount","aria-pressed={Number(amount)===value}"])assert.ok(form.includes(s));
 assert.match(form,/disabled=\{adding \|\| value<minTopUpAmount\}/);
 assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
});
test("wallet has compact support and policies instead of a corporate footer",()=>{
 assert.match(root,/location.pathname !== "\/wallet" && <SiteFooter/);
 for(const link of ["/help-support","/privacy-policy","/terms-and-conditions","/refund-cancellation-policy","/grievance-redressal","/fssai-information"])assert.ok(page.includes(link));
});
