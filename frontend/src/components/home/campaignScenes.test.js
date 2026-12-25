import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { SCENES, resolveCampaignScene, selectLaunchCampaigns, createSceneAnimation, getMotionArtwork, getSceneTrack, getSceneMotion, getBundledArtwork, getCelebrationEnvironment } from "./campaignScenes.js";
import { runCampaignAction } from "./campaignActions.js";
test("launch contains preorder, curated combos and party only; no duplicate or BYOC",()=>{
 const raw=[{id:1,type:"HERO",targetType:"COMBO",targetId:"byoc"},{id:2,type:"HERO",targetType:"COMBO",targetId:"combos"},{id:3,type:"HERO",targetType:"PARTY_ORDER"},{id:4,type:"HERO",targetType:"CATEGORY"},{id:5,type:"HERO",targetType:"PARTY_ORDER"}];
 assert.deepEqual(selectLaunchCampaigns(raw,true).map(c=>resolveCampaignScene(c).key),["preorder","combo","party"]);
 assert.deepEqual(selectLaunchCampaigns(raw,false).map(c=>resolveCampaignScene(c).key),["preorder","combo","party"]);
 assert.equal(selectLaunchCampaigns([],false).length,1);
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

test("transparent foreground uploads are opt-in and fall back safely",()=>{
 assert.equal(getMotionArtwork({visualVariant:"GREEN_DEAL",imageUrl:"https://example.com/old.jpg"}),null);
 assert.equal(getMotionArtwork({visualVariant:"MOTION_ARTWORK",imageUrl:"javascript:alert(1)"}),null);
 assert.equal(getMotionArtwork({visualVariant:"MOTION_ARTWORK",imageUrl:"//example.com/a.webp"}),null);
 assert.deepEqual(getMotionArtwork({visualVariant:"MOTION_ARTWORK",imageUrl:"https://example.com/food.webp"}),{desktop:"https://example.com/food.webp",mobile:"https://example.com/food.webp"});
 assert.deepEqual(getMotionArtwork({visualVariant:"MOTION_ARTWORK",imageUrl:"/art/a.webp",mobileImageUrl:"/art/b.webp"}),{desktop:"/art/a.webp",mobile:"/art/b.webp"});
});

test("distinct finite storyboards settle into identical static layouts",()=>{
 const signatures=[];
 for(const scene of Object.values(SCENES)){
  signatures.push(JSON.stringify(getSceneTrack(scene.key,"food",0)));
  for(const layer of ["emblem","food","title","subtitle","cta"]){
   const track=getSceneTrack(scene.key,layer);
   assert.ok(track.delay+track.duration<=1.5,"storyboard settles quickly");
   const motion=getSceneMotion(scene.key,layer,0,true),still=getSceneMotion(scene.key,layer,0,false);
   assert.deepEqual(motion.animate,still.animate);
   assert.equal(still.initial,false);assert.equal(still.transition.duration,0);
  }
 }
 assert.equal(new Set(signatures).size,3);
});

test("all three bundled premium artwork files preserve their original bytes",()=>{
 const expected=[{"key":"preorder","size":51790,"hash":"9bb26a69391dea891bdf7cab6e9ee43b9eb67dd3395198ca7ca23e4f2403d817"},{"key":"combo","size":128910,"hash":"65cf97221ea1f2f528cccc25a11de837fa28a94dfa33272a2e2c5c4315f29d56"},{"key":"party","size":67226,"hash":"a4748169194d3bbea1bced05cf3e4cf27825b306c493b59188f36115f381d0d2"}];
 for(const item of expected){
   const art=getBundledArtwork(item.key);
   assert.equal(art.desktop,art.mobile);
   const bytes=readFileSync(new URL("../../../public"+art.desktop,import.meta.url));
   assert.equal(bytes.length,item.size);
   assert.equal(bytes.subarray(0,4).toString(),"RIFF");
   assert.equal(bytes.subarray(8,12).toString(),"WEBP");
   assert.equal(createHash("sha256").update(bytes).digest("hex"),item.hash);
 }
 assert.equal(getBundledArtwork("unknown"),null);
 assert.equal(getBundledArtwork("constructor"),null);
});

test("preorder hero remains visible without inventory and uses honest copy",()=>{
 const configured=[{type:"HERO",targetType:"CAMPAIGN",targetId:"preorder"},{type:"HERO",targetType:"PARTY_ORDER"}];
 assert.deepEqual(selectLaunchCampaigns(configured,false).map(c=>resolveCampaignScene(c).key),["preorder","party"]);
 assert.deepEqual(selectLaunchCampaigns(configured,true).map(c=>resolveCampaignScene(c).key),["preorder","party"]);
 assert.equal(selectLaunchCampaigns(configured,false)[0].subtitle,"Explore the next-day menu.");
 assert.equal(selectLaunchCampaigns([{...configured[0],animationPreset:"NONE"}],false)[0].animationPreset,"PREMIUM_REVEAL");
});

test("each launch campaign has an explicit distinct visual layout",()=>{
 assert.deepEqual(Object.values(SCENES).map(s=>s.layout),["calendar-serve","menu-board","celebration-table"]);
 const scene=readFileSync(new URL("./CampaignMotionScene.jsx",import.meta.url),"utf8");
 assert.match(scene,/data-scene-layout=\{scene.layout\}/);
 const registry=readFileSync(new URL("./campaignCreatives.jsx",import.meta.url),"utf8");
 assert.match(scene,/resolveCreative\(scene.layout\)/);
 for(const motif of ["bb-preorder-clock","bb-combo-studio","bb-party-arch","BreakfastClockCreative","MenuBoardCreative","CelebrationTableCreative"])assert.ok(registry.includes(motif));
});

test("premium party banquet asset preserves full-resolution reviewed artwork",()=>{
 const env=getCelebrationEnvironment();
 assert.equal(env.desktop,env.mobile);
 const bytes=readFileSync(new URL("../../../public"+env.desktop,import.meta.url));
 assert.equal(bytes.length,163012);
 assert.equal(createHash("sha256").update(bytes).digest("hex"),"e310bd72694c0501653f500c8112aebd46b7067f1a728778f55ffb18cbabca18");
 assert.equal(getBundledArtwork("party").desktop,"/premium-artwork/party-hero.webp");
 const renderer=readFileSync(new URL("./CampaignMotionScene.jsx",import.meta.url),"utf8");
 for(const label of ["Celebrations","Office gatherings","Group orders"])assert.ok(renderer.includes(label));
});

test("combo headline uses independent live word layers, no chef-curated badge",()=>{
 const renderer=readFileSync(new URL("./CampaignMotionScene.jsx",import.meta.url),"utf8");
 const creative=readFileSync(new URL("./campaignCreatives.jsx",import.meta.url),"utf8");
 assert.match(renderer,/\["Combo","Deals"\]\.map/);
 assert.match(renderer,/<GoldenComboScene playing=\{playing\}/);
 assert.doesNotMatch(creative,/CHEF-CURATED/);
});

test("golden lid and meal use verified artwork and repeat without fading",()=>{
 const golden=readFileSync(new URL("./GoldenComboScene.jsx",import.meta.url),"utf8");
 const css=readFileSync(new URL("../../styles/campaign-motion-scene.css",import.meta.url),"utf8");
 const expected=[["combo-golden-meal.webp",48534,"6015df8fe729394aeee9c4dfc9a6ef3b90a1fabf476901e1698a9c8fe8399fdc"],["combo-golden-lid.webp",27166,"2a8f3ffa072a4c96d0a61a26f37877d843f6e7a8fb9e3d22885c4352665e0e1b"]];
 for(const [name,size,sha] of expected){
   const data=readFileSync(new URL("../../../public/premium-artwork/"+name,import.meta.url));
   assert.equal(data.length,size);assert.equal(createHash("sha256").update(data).digest("hex"),sha);
 }
 assert.match(golden,/bb-combo-golden-lid/);
 assert.match(golden,/bb-combo-golden-meal/);
 assert.match(css,/bb-golden-lid-cycle 4\.8s infinite/);
 const cycle=css.slice(css.indexOf("@keyframes bb-golden-lid-cycle"),css.indexOf("@keyframes bb-golden-interior-cycle"));
 assert.doesNotMatch(cycle,/opacity|visibility|display/);
});

test("golden combo food has a visibly larger approach and a hold before closing",()=>{
 const css=readFileSync(new URL("../../styles/campaign-motion-scene.css",import.meta.url),"utf8");
 const track=css.slice(css.indexOf("@keyframes bb-golden-meal-cycle"),css.indexOf("@media(prefers-reduced-motion:reduce)",css.indexOf("@keyframes bb-golden-meal-cycle")));
 assert.match(track,/49%,64%\{transform:translateY\(1%\) scale\(1\.52\)/);
 assert.match(track,/78%\{transform:scale\(\.98\)/);
 assert.doesNotMatch(track,/opacity|visibility|display/);
});

test("party uses independent foreground animation even when legacy campaign was static",()=>{const live=readFileSync(new URL("./PartyCelebrationLayers.jsx",import.meta.url),"utf8");const css=readFileSync(new URL("../../styles/campaign-motion-scene.css",import.meta.url),"utf8");for(const track of ["bb-party-float","bb-party-balloon-pop","bb-party-confetti-burst","bb-party-light-chase","bb-party-open-left"])assert.ok(css.includes("@keyframes "+track));assert.match(live,/data-celebration-playing=\{playing\}/);assert.equal(selectLaunchCampaigns([{targetType:"PARTY_ORDER",animationPreset:"NONE"}],false)[0].animationPreset,"PREMIUM_REVEAL");});

import { buildHeroCalendar } from "./preOrderHeroCalendar.js";
test("calendar illustration uses Kolkata dates and does not select weekends",()=>{
 const calendar=buildHeroCalendar(new Date("2026-12-20T20:00:00Z"));
 assert.equal(calendar.month,"December");
 assert.deepEqual(calendar.days.map(d=>d.date),[22,23,24,25,26]);
 assert.equal(calendar.days[calendar.selected].date,22);
 const tuesday=buildHeroCalendar(new Date("2026-12-22T09:20:00Z"));
 assert.equal(tuesday.days[tuesday.selected].date,23);
 const friday=buildHeroCalendar(new Date("2026-12-18T09:00:00Z"));
 assert.equal(friday.days[friday.selected].date,21);
 assert.equal(calendar.days[4].weekend,true);
 const spanning=buildHeroCalendar(new Date("2026-12-30T12:00:00Z"));
 assert.equal(spanning.month,"Dec – Jan");
 assert.equal(spanning.days[spanning.selected].weekend,false);
});

test("Wall of Happiness joins last, only where the wall is on, and leads to the wall",()=>{
 const raw=[{type:"HERO",targetType:"PARTY_ORDER"},{type:"HERO",targetType:"CAMPAIGN",targetId:"wall"}];
 assert.deepEqual(selectLaunchCampaigns(raw,false).map(c=>resolveCampaignScene(c).key),["preorder","party"]);
 const shown=selectLaunchCampaigns(raw,false,true);
 assert.deepEqual(shown.map(c=>resolveCampaignScene(c).key),["preorder","party","wall"]);
 const calls=[];runCampaignAction(shown[2],{openWall:()=>calls.push("wall")});assert.deepEqual(calls,["wall"]);
});
