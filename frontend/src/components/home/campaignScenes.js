// Launch whitelist is intentionally limited to the three approved business flows.
// New scene definitions can be registered without changing the renderer.
export const SCENES = Object.freeze({
 PREORDER: Object.freeze({key:"preorder",layout:"calendar-serve",theme:"sunrise",title:"Pre-Order",subtitle:"Explore the next-day menu.",ctaLabel:"Pre-order now",art:["dosa","paneer"],color:[1,.81,.39,1]}),
 COMBO: Object.freeze({key:"combo",layout:"menu-board",theme:"emerald",title:"Combo Deals",subtitle:"Full meal, one price.",ctaLabel:"Explore combos",art:["burger","dosa"],color:[.83,1,.52,1]}),
 PARTY: Object.freeze({key:"party",layout:"celebration-table",theme:"plum",title:"Party Orders",subtitle:"Good food for your whole gang.",ctaLabel:"Start party order",art:["paneer","dosa","burger"],color:[1,.79,.52,1]}),
});
export const WALL_SCENE = Object.freeze({key:"wall",layout:"photo-wall"});
export function resolveCampaignScene(campaign) {
 if (!campaign || (campaign.type && campaign.type !== "HERO")) return null;
 if (campaign.targetType==="CAMPAIGN" && campaign.targetId==="wall") return WALL_SCENE;
 if (campaign.targetType==="CAMPAIGN" && campaign.targetId==="preorder") return SCENES.PREORDER;
 if (campaign.targetType==="COMBO" && campaign.targetId!=="byoc") return SCENES.COMBO;
 if (campaign.targetType==="PARTY_ORDER") return SCENES.PARTY;
 return null;
}
export function selectLaunchCampaigns(campaigns, preOrderAvailable, wall = false) {
 const seen=new Set();
 const selected=[];
 for(const campaign of campaigns ?? []){
   const scene=resolveCampaignScene(campaign);
   if(!scene || scene===WALL_SCENE || seen.has(scene.key))continue;
   seen.add(scene.key);
   selected.push({...campaign, ...([SCENES.PARTY,SCENES.PREORDER].includes(scene) ? {animationPreset:"PREMIUM_REVEAL"} : {}), title:scene.title,ctaLabel:scene.ctaLabel,
      // Do not inherit historical promotional percentage claims or BYOC copy.
      subtitle:scene===SCENES.PREORDER&&preOrderAvailable?"Special dishes, ordered ahead.":scene.subtitle,badge:null});
 }
 // Always provide the service entry; the destination validates location inventory.
 if(!seen.has("preorder")){
  selected.push({id:"service-preorder",type:"HERO",targetType:"CAMPAIGN",targetId:"preorder",
     title:SCENES.PREORDER.title,subtitle:preOrderAvailable?"Special dishes, ordered ahead.":SCENES.PREORDER.subtitle,ctaLabel:SCENES.PREORDER.ctaLabel,
     animationPreset:"PREMIUM_REVEAL"});
 }
 if(wall)selected.push({id:"service-wall",type:"HERO",targetType:"CAMPAIGN",targetId:"wall",title:"Wall of Happiness",animationPreset:"PREMIUM_REVEAL"});
 const order=["preorder","combo","party","wall"];
 return selected.sort((a,b)=>order.indexOf(resolveCampaignScene(a).key)-order.indexOf(resolveCampaignScene(b).key));
}
// Small, original Lottie shape compositions. No external images, fonts or expressions.
// Each scene has its own motion language; food imagery is a separate DOM layer.
export function createSceneAnimation(scene) {
 const value=k=>({a:0,k});
 const easing={i:{x:[.67],y:[1]},o:{x:[.33],y:[0]}};
 const keys=(frames)=>({a:1,k:frames.map(([t,s],i)=>i===frames.length-1?{t,s}:{t,s,...easing})});
 const layer=(i,x,y,dx,dy,size,rot)=>({
  ddd:0,ind:i+1,ty:4,nm:"Accent "+i,sr:1,ip:0,op:180,st:0,bm:0,
  ks:{o:keys([[0,[0]],[18,[42]],[85,[30]],[145,[0]],[180,[0]]]),r:keys([[0,[rot]],[180,[rot+90]]]),
  p:keys([[0,[x,y,0]],[75,[x+dx,y+dy,0]],[180,[x+dx*.5,y+dy*1.5,0]]]),a:value([0,0,0]),s:keys([[0,[70,70,100]],[35,[100,100,100]],[180,[70,70,100]]])},
  shapes:[{ty:scene.key==="party"?"rc":"el",d:1,p:value([0,0]),s:value([size,scene.key==="party"?size*2.5:size]),...(scene.key==="party"?{r:value(2)}:{})},{ty:"fl",c:value(scene.color),o:value(100),r:1},{ty:"tr",p:value([0,0]),a:value([0,0]),s:value([100,100]),r:value(0),o:value(100),sk:value(0),sa:value(0)}]
 });
 const accents=Array.from({length:scene.key==="party"?12:7},(_,i)=>layer(i,58+(i*61)%264,25+(i*43)%130,((i%3)-1)*18,scene.key==="party"?48:-20,3+i%3*2,i*27));
 return {v:"5.12.2",fr:30,ip:0,op:180,w:380,h:220,nm:"Bro & Bro "+scene.key,ddd:0,assets:[],layers:accents};
}

// Explicit admin opt-in keeps legacy full-bleed photos out of the foreground.
export function getMotionArtwork(campaign) {
 if(campaign?.visualVariant!=="MOTION_ARTWORK")return null;
 const safe=value=>typeof value==="string" && (/^https:\/\//i.test(value)||(/^\/(?!\/)/.test(value)&&!value.includes("\\"))) ? value:null;
 const desktop=safe(campaign.imageUrl),mobile=safe(campaign.mobileImageUrl);
 if(!desktop&&!mobile)return null;
 return {desktop:desktop||mobile,mobile:mobile||desktop};
}

// Separate, finite storyboards: breakfast glides in, curated combos enter
// laterally, and party platters rise into the stage. No floating text stickers.
// Every track settles at its original layout so reduced motion is identical.
const STORYBOARDS = {
 preorder:{emblem:{delay:.05,duration:.85,x:14,y:-20,scale:.86,rotate:-14},
  food:[{delay:.13,duration:.88,x:24,y:11,scale:.90,rotate:-2},{delay:.18,duration:.74,x:20,y:-12,scale:.84,rotate:5}],
  title:{delay:.20,duration:.62,x:-12,y:8,scale:.96,rotate:0},subtitle:{delay:.48,duration:.55,x:0,y:8,scale:1,rotate:0},cta:{delay:.40,duration:.42,x:0,y:6,scale:.98,rotate:0}},
 combo:{emblem:{delay:.38,duration:.62,x:8,y:-12,scale:.72,rotate:10},
  food:[{delay:.06,duration:.88,x:32,y:4,scale:.89,rotate:3},{delay:.24,duration:.78,x:-28,y:-18,scale:.86,rotate:-8}],
  title:{delay:.30,duration:.68,x:-18,y:0,scale:.92,rotate:-3},subtitle:{delay:.58,duration:.55,x:0,y:8,scale:1,rotate:0},cta:{delay:.44,duration:.44,x:0,y:6,scale:.98,rotate:0}},
 party:{emblem:{delay:.16,duration:.84,x:12,y:-16,scale:.76,rotate:-20},
  food:[{delay:.18,duration:.91,x:14,y:22,scale:.88,rotate:-2},{delay:.12,duration:.75,x:30,y:-10,scale:.82,rotate:9},{delay:.22,duration:.78,x:-26,y:-10,scale:.84,rotate:-10}],
  title:{delay:.10,duration:.76,x:-10,y:12,scale:.88,rotate:-3},subtitle:{delay:.54,duration:.55,x:0,y:8,scale:1,rotate:0},cta:{delay:.46,duration:.44,x:0,y:6,scale:.98,rotate:0}},
};
export function getSceneTrack(sceneKey,layer,index=0){
 const board=STORYBOARDS[sceneKey]??STORYBOARDS.preorder;
 const track=layer==="food"?(board.food[index]??board.food[0]):board[layer];
 return track??{delay:0,duration:.48,x:0,y:6,scale:1,rotate:0};
}
export function getSceneMotion(sceneKey,layer,index,playing){
 const end={opacity:1,x:0,y:0,scale:1,rotate:0};
 if(!playing)return {initial:false,animate:end,transition:{duration:0}};
 const {delay,duration,...start}=getSceneTrack(sceneKey,layer,index);
 return {initial:{opacity:0,...start},animate:end,transition:{delay,duration,ease:[.19,1,.22,1]}};
}

// Local, original artwork: no remote image requests or admin setup required.
const BUNDLED_ARTWORK = Object.freeze({"preorder":"/premium-artwork/preorder-hero.webp","combo":"/premium-artwork/combo-meal-premium.webp","party":"/premium-artwork/party-hero.webp"});
export function getBundledArtwork(sceneKey) {
 const url=Object.hasOwn(BUNDLED_ARTWORK,sceneKey)?BUNDLED_ARTWORK[sceneKey]:null;
 return url?{desktop:url,mobile:url}:null;
}

// Full cinematic scene; original transparent platter remains the fallback.
export function getCelebrationEnvironment(){
 const url="/premium-artwork/party-celebration-environment.webp";
 return {desktop:url,mobile:url};
}

export function getGoldenComboArtwork(){
 return {meal:"/premium-artwork/combo-golden-meal.webp",lid:"/premium-artwork/combo-golden-lid.webp"};
}
