import test from "node:test";
import assert from "node:assert/strict";
import { SCENES, resolveCampaignScene, selectLaunchCampaigns, createSceneAnimation } from "./campaignScenes.js";
import { runCampaignAction } from "./campaignActions.js";
test("launch contains preorder, curated combos and party only; no duplicate or BYOC",()=>{
 const raw=[{id:1,type:"HERO",targetType:"COMBO",targetId:"byoc"},{id:2,type:"HERO",targetType:"COMBO",targetId:"combos"},{id:3,type:"HERO",targetType:"PARTY_ORDER"},{id:4,type:"HERO",targetType:"CATEGORY"},{id:5,type:"HERO",targetType:"PARTY_ORDER"}];
 assert.deepEqual(selectLaunchCampaigns(raw,true).map(c=>resolveCampaignScene(c).key),["preorder","combo","party"]);
 assert.deepEqual(selectLaunchCampaigns(raw,false).map(c=>resolveCampaignScene(c).key),["combo","party"]);
 assert.equal(selectLaunchCampaigns([],false).length,0);
});
test("launch actions reuse existing order workflows",()=>{
 const calls=[];const handlers={openPreOrder:()=>calls.push("preorder"),openCombos:()=>calls.push("combo"),openPartyOrder:()=>calls.push("party"),openByoc:()=>calls.push("byoc")};
 const selected=selectLaunchCampaigns([{targetType:"COMBO",targetId:"combos"},{targetType:"PARTY_ORDER"},{targetType:"COMBO",targetId:"byoc"}],true);
 selected.forEach(c=>runCampaignAction(c,handlers));
 assert.deepEqual(calls,["preorder","combo","party"]);
});
test("Lottie compositions are self-contained and have independent layers",()=>{
 for(const scene of Object.values(SCENES)){
  const asset=createSceneAnimation(scene);
  assert.equal(asset.fr,30);assert.equal(asset.op,180);assert.equal(asset.assets.length,0);
  assert.ok(asset.layers.length>=7);assert.equal(new Set(asset.layers.map(l=>l.ind)).size,asset.layers.length);
  assert.ok(asset.layers.every(l=>l.ty===4 && l.ks.p.a===1));
  assert.ok(JSON.stringify(asset).length<40000);
 }
});
