import test from "node:test";
import assert from "node:assert/strict";
import { saveFile } from "./saveFile.js";

function browser(platform) {
  const calls = [];
  const link = { click: () => calls.push("click"), remove: () => {} };
  return { calls, link, Capacitor: platform && { getPlatform: () => platform }, URL: { createObjectURL: () => "blob:1", revokeObjectURL: () => calls.push("revoke") },
    document: { createElement: () => link, body: { append: () => {} } }, setTimeout: (run, wait) => calls.push(["later", wait]) };
}

test("the iPhone app opens the file in its own viewer", async () => {
  const win = browser("ios"), opened = [];
  await saveFile("pdf", "Invoice.pdf", { win, viewer: { open: async (file) => opened.push(file) }, encode: async () => "QQ==" });
  assert.deepEqual(opened, [{ name: "Invoice.pdf", data: "QQ==" }]);
  assert.deepEqual(win.calls, []);
});

test("a viewer problem reaches the page, so it can say so", async () => {
  await assert.rejects(saveFile("pdf", "Invoice.pdf", { win: browser("ios"), viewer: { open: async () => { throw new Error("no"); } }, encode: async () => "" }));
});

test("browsers download it, and the link outlives the click", async () => {
  for (const platform of [undefined, "web"]) {
    const win = browser(platform);
    await saveFile("pdf", "Invoice.pdf", { win });
    assert.equal(win.link.download, "Invoice.pdf");
    assert.deepEqual(win.calls, ["click", ["later", 60_000]]);
  }
});
