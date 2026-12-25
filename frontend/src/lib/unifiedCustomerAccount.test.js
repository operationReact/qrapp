import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("customer account entry points share the account destination", () => {
  const nav = read("../components/shared/MobileMenu.jsx");
  const header = read("../components/shared/Navbar.jsx");
  const storefront = read("../components/home/CustomerStorefrontHeader.jsx");
  assert.match(nav, /to=\{signedIn \? "\/profile" : "\/login"\}/);
  assert.doesNotMatch(nav, /UserAccountDrawerContent|DrawerTrigger/);
  assert.match(header, /to="\/profile"\s+search=\{\{view:"account"\}\}/);
  assert.doesNotMatch(header, /DropdownMenuTrigger/);
  assert.match(storefront, /search=\{user \|\| socialIdentity \? \{view:"account"\}/);
});

test("account dashboard separates editable information, security and special days", () => {
  const profile = read("../routes/profile.jsx");
  assert.match(profile, /validateSearch:/);
  assert.match(profile, /view === "account" \? <>/);
  assert.match(profile, /view === "edit"/);
  assert.match(profile, /view === "celebrations"/);
  assert.match(profile, /view === "security"/);
  assert.match(profile, /<VerifiedProfilePage key=\{view\}/);
  assert.match(profile, /updateMutation\.mutate\(\{ currentPassword: form.currentPassword, newPassword: form.newPassword \}\)/);
  assert.match(profile, /deleteCurrentUser\(deletePassword\)/);
  assert.match(profile, /disabled=\{!deleteConfirmed \|\| !deletePassword \|\| deleteAccountMutation\.isPending\}/);
  assert.match(profile, /<SocialAccount\/>/);
  assert.doesNotMatch(profile, /<MobileMenu/);
  const pages = /const FOOTER_PAGES = new Set\(\[(.+)\]\)/.exec(read("../routes/__root.jsx"))[1];
  for (const path of ["/", "/about-us", "/privacy-policy", "/fssai-information"]) assert.ok(pages.includes(`"${path}"`), path);
  for (const path of ["profile", "wallet", "party-orders", "new-party-order", "wall-of-happiness", "cart", "essentials", "support"]) assert.ok(!pages.includes(`"/${path}"`), path);
});

test("compact account styling uses dedicated colors and aligned action rows", () => {
  const profile = read("../routes/profile.jsx");
  const css = read("../styles/customer-account.css");
  assert.match(profile, /import "@\/styles\/customer-account\.css"/);
  assert.match(profile, /className="bb-account-rewards" data-testid="account-rewards"/);
  assert.match(css, /background:#24211f linear-gradient[^;]+!important/);
  assert.match(css, /\.bb-account-rewards h2 \{ color:#fff !important/);
  assert.match(css, /\.bb-account-quick \{ display:grid; grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /min-height:44px/);
  assert.match(css, /env\(safe-area-inset-bottom, 0px\)/);
  assert.match(profile, /bb-account-date-placeholder/);
  assert.doesNotMatch(profile, /motion-safe:fade-in/);
});

test("floating dock is mounted exclusively on Home", () => {
  assert.match(read("../components/shared/MobileMenu.jsx"), /if \(!isMobile \|\| location\.pathname !== "\/"\) return null/);
  assert.match(read("../routes/index.jsx"), /<MobileMenu storefront/);
  for(const route of ["profile","orders","party-orders","new-party-order","essentials","categories.$categoryId"]) assert.doesNotMatch(read("../routes/"+route+".jsx"), /<MobileMenu/);
});
