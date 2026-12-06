import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("customer account entry points share the account destination", () => {
  const nav = read("../components/shared/MobileMenu.jsx");
  const header = read("../components/shared/Navbar.jsx");
  const storefront = read("../components/home/CustomerStorefrontHeader.jsx");
  assert.match(nav, /to=\{user\?\.token \|\| socialIdentity \? "\/profile" : "\/login"\}/);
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
  assert.match(profile, /<MobileMenu storefront/);
  assert.match(read("../routes/__root.jsx"), /location\.pathname !== "\/profile" && <SiteFooter/);
});
