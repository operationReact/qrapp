import test from "node:test";
import assert from "node:assert/strict";
import { isAppleTouch, stopFocusZoom } from "./focusZoom.js";

const iphone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", maxTouchPoints: 5 };
const ipad = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 };
const mac = { ...ipad, maxTouchPoints: 0 }, android = { userAgent: "Mozilla/5.0 (Linux; Android 15)", maxTouchPoints: 5 };
const page = () => { const meta = { content: "width=device-width, initial-scale=1.0, viewport-fit=cover" }; return { meta, querySelector: () => meta }; };

test("only Apple touch devices are changed", () => {
  assert.deepEqual([iphone, ipad, mac, android].map(isAppleTouch), [true, true, false, false]);
  const doc = page(); stopFocusZoom(doc, android);
  assert.doesNotMatch(doc.meta.content, /maximum-scale/);
});
test("the scale limit is added once and the rest is kept", () => {
  const doc = page(); stopFocusZoom(doc, iphone); stopFocusZoom(doc, iphone);
  assert.equal(doc.meta.content, "width=device-width, initial-scale=1.0, viewport-fit=cover, maximum-scale=1");
  stopFocusZoom({ querySelector: () => null }, iphone);
});
