import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rememberGoogleLink,getPendingGoogleLink,clearPendingGoogleLink} from "./pendingGoogleLink.js";
test("pending provider ticket is not a full session and can be cleared",()=>{
 rememberGoogleLink({ticket:"test-ticket",provider:"Apple",name:"Test"});
 assert.equal(getPendingGoogleLink().provider,"Apple");
 assert.equal(getPendingGoogleLink().token,undefined);
 clearPendingGoogleLink();
 assert.equal(getPendingGoogleLink(),null);
});
test("expired provider tickets require a fresh sign-in",()=>{
 const original=Date.now;
 try {Date.now=()=>1000;rememberGoogleLink({ticket:"test-ticket"});Date.now=()=>3601001;assert.equal(getPendingGoogleLink(),null);}
 finally{Date.now=original;clearPendingGoogleLink();}
});
test("new social identity goes to menu unless already at checkout",()=>{
 const login=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
 assert.match(login,/from === "\/cart" \? "\/register" : "\/"/);
 const cart=readFileSync(new URL("../routes/cart.jsx",import.meta.url),"utf8");
 assert.match(cart,/getPendingGoogleLink\(\) \? "\/register" : "\/login"/);
 assert.match(cart,/Verify & continue/);
});
