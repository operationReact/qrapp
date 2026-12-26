import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const motionQuery="(prefers-reduced-motion: reduce)";
function subscribeMotion(listener){
 const media=window.matchMedia(motionQuery);
 media.addEventListener("change",listener);
 return ()=>media.removeEventListener("change",listener);
}
const readMotion=()=>window.matchMedia(motionQuery).matches;
const dishes=[
 {src:"/premium-artwork/entry-food-composition.webp",width:660,height:502},
 {src:"/premium-artwork/preorder-hero.webp",width:512,height:334},
 {src:"/premium-artwork/party-hero.webp",width:512,height:274},
];
// Small original Lottie accents, behind the food, no text or external assets.
// Only three soft glints, in a seamless 3.2-second loop.
export function createSigninAccents(){
 const val=k=>({a:0,k});
 const key=frames=>({a:1,k:frames.map(([t,s],i)=>i===frames.length-1?{t,s}:{t,s,i:{x:[.67],y:[1]},o:{x:[.33],y:[0]}})});
 const layers=[[32,32,3],[153,29,2.4],[177,74,2]].map(([x,y,size],i)=>({
   ddd:0,ind:i+1,ty:4,nm:"Warm glint "+i,sr:1,ip:0,op:96,st:0,bm:0,
   ks:{o:key([[0,[0]],[18+i*6,[36]],[54+i*6,[18]],[90,[0]],[96,[0]]]),r:val(0),p:key([[0,[x,y,0]],[96,[x+3,y-8,0]]]),a:val([0,0,0]),s:val([100,100,100])},
   shapes:[{ty:"el",d:1,p:val([0,0]),s:val([size,size])},{ty:"fl",c:val([.82,.47,.19,1]),o:val(100),r:1},{ty:"tr",p:val([0,0]),a:val([0,0]),s:val([100,100]),r:val(0),o:val(100),sk:val(0),sa:val(0)}]
 }));
 return {v:"5.12.2",fr:30,ip:0,op:96,w:200,h:150,nm:"Bro & Bro sign-in",ddd:0,assets:[],layers};
}
export default function SigninFoodScene({paused=false}){
 const reduced=useSyncExternalStore(subscribeMotion,readMotion,()=>true);
 const [visible,setVisible]=useState(()=>!document.hidden);
 const [inView,setInView]=useState(true);
 const [ready,setReady]=useState(false);
 const root=useRef(null),accents=useRef(null);
 useEffect(()=>{
  const sync=()=>setVisible(!document.hidden);
  document.addEventListener("visibilitychange",sync);
  const observer=typeof IntersectionObserver!=="undefined"?new IntersectionObserver((entries) => setInView(entries.at(-1).isIntersecting)):null;
  if(observer&&root.current)observer.observe(root.current);
  return ()=>{document.removeEventListener("visibilitychange",sync);observer?.disconnect();};
 },[]);
 // Never fade into an undecoded or failed image. A static first platter is
 // always usable; failed optional artwork simply disables the rotation.
 useEffect(()=>{
  let cancelled=false;
  const images=[...root.current.querySelectorAll("img")];
  Promise.all(images.map(image=>image.decode())).then(()=>{if(!cancelled)setReady(true);}).catch(()=>{});
  return ()=>{cancelled=true;};
 },[]);
 const playing=ready&&!reduced&&!paused;
 const active=playing&&visible&&inView;
 useEffect(()=>{
  if(!active||!accents.current)return;
  const host=accents.current;let disposed=false,player;
  import("lottie-web/build/player/lottie_light.js").then(({default:lottie})=>{
   if(disposed)return;
   player=lottie.loadAnimation({container:host,renderer:"svg",loop:true,autoplay:true,
     animationData:createSigninAccents(),rendererSettings:{preserveAspectRatio:"xMidYMid meet"}});
   player.addEventListener("enterFrame",event=>{host.dataset.frame=String(event.currentTime);});
   host.dataset.engine="lottie";
  }).catch(()=>{/* CSS artwork rotation remains usable. */});
  return ()=>{disposed=true;player?.destroy();host.replaceChildren();delete host.dataset.engine;delete host.dataset.frame;};
 },[active]);
 return <div ref={root} className="bb-premium-food bb-signin-food-scene" data-motion-paused={!playing} data-active={active} aria-hidden="true">
  <div className="bb-signin-food-halo"/>
  <div ref={accents} className="bb-signin-lottie"/>
  {dishes.map((dish,i)=><img key={dish.src} className="bb-signin-food-art" data-dish-index={i}
   src={dish.src} width={dish.width} height={dish.height} alt="" decoding="async"
   fetchPriority={i===0?"high":"low"} draggable={false}/>)}
 </div>;
}
