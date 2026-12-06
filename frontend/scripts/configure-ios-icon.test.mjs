import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { configureAppIcon, validateIcon, ICON_FILENAME } from "./configure-ios-icon.mjs";

test("native icon replaces template, is opaque, and is idempotent", {skip:process.platform!=="darwin"}, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "brobro-icon-"));
  try {
    const dir = path.join(root, "ios/App/App/Assets.xcassets/AppIcon.appiconset");
    fs.mkdirSync(dir, {recursive:true});
    fs.writeFileSync(path.join(dir, "Contents.json"), JSON.stringify({images:[{filename:"AppIcon-512@2x.png"}]}));
    fs.writeFileSync(path.join(dir, "AppIcon-512@2x.png"), "template");
    configureAppIcon(root);
    const first = fs.readFileSync(path.join(dir, ICON_FILENAME));
    validateIcon(first);
    assert.equal(fs.existsSync(path.join(dir, "AppIcon-512@2x.png")),false);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,"Contents.json"),"utf8")).images,
      [{filename:ICON_FILENAME,idiom:"universal",platform:"ios",size:"1024x1024"}]);
    configureAppIcon(root);
    assert.deepEqual(fs.readFileSync(path.join(dir, ICON_FILENAME)),first);
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
test("reject incorrect PNG and transparency", () => {
  assert.throws(()=>validateIcon(Buffer.from("not an icon")));
  const png=Buffer.alloc(33);
  Buffer.from("89504e470d0a1a0a","hex").copy(png);
  png.write("IHDR",12); png.writeUInt32BE(1024,16); png.writeUInt32BE(1024,20);
  png[24]=8; png[25]=6;
  assert.throws(()=>validateIcon(png));
  png[25]=2; png.writeUInt32BE(512,16);
  assert.throws(()=>validateIcon(png));
});
