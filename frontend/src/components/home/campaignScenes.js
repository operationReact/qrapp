// Launch whitelist is intentionally limited to the three approved business flows.
// New scene definitions can be registered without changing the renderer.
export const SCENES = Object.freeze({
 PREORDER: Object.freeze({key:"preorder",theme:"sunrise",title:"Pre-Order",subtitle:"Plan your next meal ahead.",ctaLabel:"Pre-order now",art:["dosa","paneer"],color:[1,.81,.39,1]}),
 COMBO: Object.freeze({key:"combo",theme:"emerald",title:"Combo Deals",subtitle:"Discover our curated meal combinations.",ctaLabel:"Explore combos",art:["burger","dosa"],color:[.83,1,.52,1]}),
 PARTY: Object.freeze({key:"party",theme:"plum",title:"Party Orders",subtitle:"Make your next celebration delicious.",ctaLabel:"Start party order",art:["paneer","dosa","burger"],color:[1,.79,.52,1]}),
});
export function resolveCampaignScene(campaign) {
 if (!campaign || (campaign.type && campaign.type !== "HERO")) return null;
 if (campaign.targetType==="CAMPAIGN" && campaign.targetId==="preorder") return SCENES.PREORDER;
 if (campaign.targetType==="COMBO" && campaign.targetId!=="byoc") return SCENES.COMBO;
 if (campaign.targetType==="PARTY_ORDER") return SCENES.PARTY;
 return null;
}
export function selectLaunchCampaigns(campaigns, preOrderAvailable) {
 const seen=new Set();
 const selected=[];
 for(const campaign of campaigns ?? []){
   const scene=resolveCampaignScene(campaign);
   if(!scene || seen.has(scene.key))continue;
   if(scene===SCENES.PREORDER && !preOrderAvailable)continue;
   seen.add(scene.key);
   selected.push({...campaign, title:scene.title,ctaLabel:scene.ctaLabel,
      // Do not inherit historical promotional percentage claims or BYOC copy.
      subtitle:scene.subtitle,badge:null});
 }
 // Explicitly requested first-class pre-order entry point, available only when
 // the existing public endpoint returns eligible items for the active location.
 if(preOrderAvailable && !seen.has("preorder")){
  selected.push({id:"service-preorder",type:"HERO",targetType:"CAMPAIGN",targetId:"preorder",
     title:SCENES.PREORDER.title,subtitle:SCENES.PREORDER.subtitle,ctaLabel:SCENES.PREORDER.ctaLabel,
     animationPreset:"PREMIUM_REVEAL"});
 }
 return selected.sort((a,b)=>["preorder","combo","party"].indexOf(resolveCampaignScene(a).key)-["preorder","combo","party"].indexOf(resolveCampaignScene(b).key));
}
// Small, original Lottie shape compositions. No external images, fonts or expressions.
// Each scene has its own motion language; food imagery is a separate DOM layer.
export function createSceneAnimation(scene) {
 const value=k=>({a:0,k});
 const easing={i:{x:[.67],y:[1]},o:{x:[.33],y:[0]}};
 const keys=(frames)=>({a:1,k:frames.map(([t,s],i)=>i===frames.length-1?{t,s}:{t,s,...easing})});
 const layer=(i,x,y,dx,dy,size,rot)=>({
  ddd:0,ind:i+1,ty:4,nm:"Accent "+i,sr:1,ip:0,op:180,st:0,bm:0,
  ks:{o:keys([[0,[0]],[18,[70]],[110,[55]],[175,[0]],[180,[0]]]),r:keys([[0,[rot]],[180,[rot+90]]]),
  p:keys([[0,[x,y,0]],[90,[x+dx,y+dy,0]],[180,[x+dx*.5,y+dy*1.5,0]]]),a:value([0,0,0]),s:keys([[0,[70,70,100]],[35,[100,100,100]],[180,[70,70,100]]])},
  shapes:[{ty:scene.key==="party"?"rc":"el",d:1,p:value([0,0]),s:value([size,scene.key==="party"?size*2.5:size]),...(scene.key==="party"?{r:value(2)}:{})},{ty:"fl",c:value(scene.color),o:value(100),r:1},{ty:"tr",p:value([0,0]),a:value([0,0]),s:value([100,100]),r:value(0),o:value(100),sk:value(0),sa:value(0)}]
 });
 const accents=Array.from({length:scene.key==="party"?12:7},(_,i)=>layer(i,22+(i*61)%340,35+(i*43)%156,((i%3)-1)*24,scene.key==="party"?65:-26,4+i%3*2,i*27));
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
