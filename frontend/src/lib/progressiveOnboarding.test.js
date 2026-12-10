import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rememberGoogleLink,getPendingGoogleLink,clearPendingGoogleLink,confirmSocialLocation,setSocialRegistrationPhone,getSocialRegistrationPhone} from "./pendingGoogleLink.js";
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
test("social onboarding defers profile completion until checkout",()=>{
 const login=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
 assert.match(login,/isCustomerCheckout\(from\) \? "\/register" : "\/"/);
 assert.match(login,/const verifyAtSignIn = \(from === "\/cart" \|\| from === "\/pre-orders"\)/);
 const cart=readFileSync(new URL("../routes/cart.jsx",import.meta.url),"utf8");
 assert.match(cart,/pendingSocial \? "\/register" : "\/login"/);
 assert.match(cart,/Complete profile & continue/);
 const register=readFileSync(new URL("../routes/(auth)/register.jsx",import.meta.url),"utf8");
 assert.match(register,/googleLink && !isCustomerCheckout\(from\)/);
 assert.match(register,/Sign in instead/);
 const profile=readFileSync(new URL("../components/SocialAccount.jsx",import.meta.url),"utf8");
 assert.doesNotMatch(profile,/Complete your profile|Complete profile|go\("\/register"/);
});

test("social identity has a separate state and records food court confirmation",()=>{
 rememberGoogleLink({ticket:"test-ticket",provider:"Google",name:"Test"});
 try {assert.equal(getPendingGoogleLink().locationConfirmed,false);confirmSocialLocation();assert.equal(getPendingGoogleLink().locationConfirmed,true);assert.equal(getPendingGoogleLink().token,undefined);}
 finally {clearPendingGoogleLink();}
});
test("social account UI avoids login loops, and homepage has no confirmation banner",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.match(read("../context/AuthContext.jsx"),/useSyncExternalStore\(subscribePendingGoogleLink/);
 const mobile=read("../components/shared/MobileMenu.jsx");
 assert.match(mobile,/const signedIn = Boolean\(user\?\.token \|\| socialIdentity\)/);
 assert.match(mobile,/to=\{signedIn \? "\/profile" : "\/login"\}/);
 assert.match(mobile,/const accountLabel = signedIn \? "Account" : "Login"/);
 assert.match(mobile,/aria-label=\{accountLabel\}/);
 const home=read("../routes/index.jsx");
 assert.match(home,/function HomeEntry\(\) \{[\s\S]*?return <MenuPage \/>;/);
 assert.doesNotMatch(home,/function HomeEntry\(\) \{[^}]*Navigate/);
 assert.doesNotMatch(mobile,/UserAccountDrawerContent|DrawerTrigger/);
 assert.match(read("../routes/profile.jsx"),/<SocialAccount\/>/);
 assert.match(read("../components/shared/Navbar.jsx"),/!user && !socialIdentity/);
 assert.match(read("../routes/profile.jsx"),/if \(socialIdentity\) return/);
 assert.doesNotMatch(read("../routes/index.jsx"),/<GuestOrderNotice/);
 const header=read("../components/home/CustomerStorefrontHeader.jsx");
 assert.match(header,/user \|\| socialIdentity \? "\/profile" : "\/login"/);
 assert.match(header,/user \|\| socialIdentity \? "Open account" : "Sign in"/);
 assert.match(read("../components/home/GuestOrderNotice.jsx"),/if \(social\) return null/);
 assert.match(read("../components/home/SocialLocationDialog.jsx"),/confirmSocialLocation\(\)/);
 assert.match(read("../components/home/SocialLocationDialog.jsx"),/navigator\.geolocation\.getCurrentPosition/);
 assert.match(read("../styles/auth-login.css"),/background:#fb2c37/);
});

test("social registration phone draft stays in memory and is cleared when the ticket changes",()=>{
 rememberGoogleLink({ticket:"fixture",provider:"Google"});
 setSocialRegistrationPhone("9876543210");
 assert.equal(getSocialRegistrationPhone(),"9876543210");
 assert.equal(getPendingGoogleLink().phone,undefined);
 rememberGoogleLink({ticket:"other-fixture",provider:"Apple"});
 assert.equal(getSocialRegistrationPhone(),"");
 setSocialRegistrationPhone("9876543210");clearPendingGoogleLink();
 assert.equal(getSocialRegistrationPhone(),"");
});
