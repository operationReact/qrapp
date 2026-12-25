import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasPhotoSharing, isCustomerOnlyApp } from "./loginOptions.js";

const app = (platform) => ({ Capacitor: { getPlatform: () => platform } });
test("only the iPhone app hides the business logins", () => {
  assert.equal(isCustomerOnlyApp(app("ios")), true);
  assert.equal(isCustomerOnlyApp(app("android")), false);
  assert.equal(isCustomerOnlyApp(app("web")), false);
  assert.equal(isCustomerOnlyApp({}), false);
  assert.equal(isCustomerOnlyApp(undefined), false);
});
test("the login screen starts on the customer form in the iPhone app", () => {
  const route = readFileSync(new URL("../routes/(auth)/login.jsx", import.meta.url), "utf8");
  assert.match(route, /customerOnly \|\| getPendingGoogleLink\(\)/);
  assert.match(route, /!googleLink && !customerOnly && <>\s*\{\(googleAvailable/);
});

test("photo sharing is on the website and Android, not in the iPhone app", () => {
  assert.equal(hasPhotoSharing(app("ios")), false);
  assert.equal(hasPhotoSharing(app("android")), true);
  assert.equal(hasPhotoSharing(app("web")), true);
  assert.equal(hasPhotoSharing({}), true);
});
