import test from "node:test";
import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { imageSrcSet, smallImage } from "./smallImage.js";
import { isSavable, restoreSavedMenu, saveMenu } from "./savedMenu.js";

const HOST = "https://broandbro-prod-media-1.s3.ap-south-1.amazonaws.com";
test("food photos use the nearest small copy", () => {
  assert.equal(smallImage(`${HOST}/locations/menu-images/2/a-1.png`), `${HOST}/locations/menu-images/2/a-1.w480.jpg`);
  assert.equal(smallImage(`${HOST}/categories/3/ai/b.jpg`, 200), `${HOST}/categories/3/ai/b.w240.jpg`);
  assert.equal(smallImage(`${HOST}/categories/3/ai/b.png`, 5000), `${HOST}/categories/3/ai/b.w1024.jpg`);
});
test("everything else is left alone", () => {
  for (const src of [null, undefined, "", "/bro-logo.png", `${HOST}/categories/3/motion/x/layer.png`, `${HOST}/campaigns/a.png`, "https://example.com/categories/a.png", `${HOST}/categories/3/ai/b.w480.jpg`])
    assert.equal(smallImage(src), src);
});
test("only public menu data is saved", () => {
  assert.ok(isSavable(["menu", 2, {}]) && isSavable(["locations", "public"]));
  for (const key of [["orders"], ["wallet", "balance"], ["current-user"], ["locations", "accessible"], ["home-campaigns", "admin-list", "all"]]) assert.equal(isSavable(key), false);
});
test("a saved menu shows at once but still counts as out of date", () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  const first = new QueryClient(); first.setQueryData(["menu", 2, {}], [{ id: 1 }]); first.setQueryData(["orders"], ["private"]); saveMenu(first, storage);
  assert.doesNotMatch([...store.values()].join(), /private/);
  const next = new QueryClient(); restoreSavedMenu(next, storage);
  assert.deepEqual(next.getQueryData(["menu", 2, {}]), [{ id: 1 }]);
  assert.equal(next.getQueryCache().find({ queryKey: ["menu", 2, {}] }).isStaleByTime(15000), true);
  const late = new QueryClient(); restoreSavedMenu(late, storage, Date.now() + 1000 * 60 * 60 * 24 * 4);
  assert.equal(late.getQueryData(["menu", 2, {}]), undefined);
  store.set("bb-saved-menu-v1", "{broken"); restoreSavedMenu(new QueryClient(), storage);
});

test("photos list every copy so sharp screens get a bigger one", () => {
  const HOST2 = "https://bb.s3.ap-south-1.amazonaws.com";
  assert.equal(imageSrcSet(`${HOST2}/locations/menu-images/2/a-1.png`),
    `${HOST2}/locations/menu-images/2/a-1.w240.jpg 240w, ${HOST2}/locations/menu-images/2/a-1.w480.jpg 480w, ${HOST2}/locations/menu-images/2/a-1.w1024.jpg 1024w`);
  assert.equal(imageSrcSet("https://example.com/a.png"), "");
  assert.equal(imageSrcSet(`${HOST2}/locations/menu-images/2/a-1.w480.jpg`), "");
});

test("no photo is pinned to one small copy", async () => {
  const { readFileSync, readdirSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = new URL("../components/", import.meta.url).pathname;
  const files = [];
  const walk = (dir) => readdirSync(dir).forEach((n) => { const p = join(dir, n); statSync(p).isDirectory() ? walk(p) : /\.jsx$/.test(n) && files.push(p); });
  walk(root);
  for (const f of files) assert.ok(!/<FastImage[^>]*\bwidth=\{/.test(readFileSync(f, "utf8")), `${f} pins a copy width; use sizes`);
});
