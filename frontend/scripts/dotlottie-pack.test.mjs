import test from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { SCENES, createSceneAnimation } from "../src/components/home/campaignScenes.js";
import { packScene, campaignMotionPackages } from "./dotlottie-pack.mjs";
test("all three scenes use deterministic compressed dotLottie v2 packages",()=>{
 for(const scene of Object.values(SCENES)){
  const zip=packScene(scene);assert.deepEqual(zip,packScene(scene));
  const entries={};let at=0;
  while(zip.readUInt32LE(at)===0x04034b50){
   assert.equal(zip.readUInt16LE(at+8),8);
   const length=zip.readUInt32LE(at+18),nameLength=zip.readUInt16LE(at+26),extra=zip.readUInt16LE(at+28);
   const name=zip.toString("utf8",at+30,at+30+nameLength),start=at+30+nameLength+extra;
   entries[name]=JSON.parse(inflateRawSync(zip.subarray(start,start+length)).toString());
   at=start+length;
  }
  assert.deepEqual(entries["manifest.json"].animations,[{id:scene.key}]);
  assert.equal(entries["manifest.json"].version,"2");
  assert.deepEqual(entries["a/"+scene.key+".json"],createSceneAnimation(scene));
  assert.ok(zip.length<JSON.stringify(createSceneAnimation(scene)).length/2,"compression reduces asset size by more than 50%");
  assert.ok(zip.length<6000,"scene archive budget");
  assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);
 }
 const plugin=campaignMotionPackages();assert.ok(plugin.load(plugin.resolveId("virtual:bb-motion-packages")).includes("preorder"));
});
