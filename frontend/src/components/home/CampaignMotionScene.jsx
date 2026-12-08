import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { CaretRightIcon } from "@phosphor-icons/react";
import { createSceneAnimation, getMotionArtwork } from "./campaignScenes";
import { runCampaignAction } from "./campaignActions";
import "@/styles/campaign-motion-scene.css";

// Prefer compressed dotLottie, keep SVG as a resilient fallback. Only the active
// scene owns a renderer; all resources are released on slide/visibility changes.
function SceneAccents({ scene, playing }) {
 const host=useRef(null);
 useEffect(()=>{
   if(!playing || !host.current)return;
   const node=host.current;
   let disposed=false,player,fallingBack=false,timer;
   const fallback=()=>{
     if(disposed||fallingBack)return;
     fallingBack=true;clearTimeout(timer);player?.destroy();player=null;
     node.replaceChildren();node.dataset.engine="svg";
     import("lottie-web/build/player/lottie_light.js").then(({default:lottie})=>{
       if(disposed)return;
       player=lottie.loadAnimation({container:node,renderer:"svg",loop:false,autoplay:true,
         animationData:createSceneAnimation(scene),rendererSettings:{preserveAspectRatio:"xMidYMid slice"}});
     }).catch(()=>{node.dataset.engine="static";});
   };
   const canvas=document.createElement("canvas");canvas.setAttribute("aria-hidden","true");node.append(canvas);
   node.dataset.engine="loading";
   timer=window.setTimeout(fallback,4000);
   import("./dotlottieRuntime").then(({createDotLottieScene})=>{
     if(disposed||fallingBack)return;
     player=createDotLottieScene(canvas,scene.key,frame=>{
       if(disposed||fallingBack)return;
       clearTimeout(timer);node.dataset.engine="dotlottie";node.dataset.frame=String(frame);
     },fallback);
   }).catch(fallback);
   return ()=>{disposed=true;clearTimeout(timer);player?.destroy();node.replaceChildren();delete node.dataset.engine;delete node.dataset.frame;};
 },[scene,playing]);
 return <div ref={host} className="bb-motion-accents" aria-hidden="true"/>;
}

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(listener) {
 const media=window.matchMedia(motionQuery);
 media.addEventListener("change",listener);
 return ()=>media.removeEventListener("change",listener);
}
function readMotion(){return window.matchMedia(motionQuery).matches;}

export default function CampaignMotionScene({campaign,scene,handlers,preview=false,replayKey=0}){
 const reduced=useSyncExternalStore(subscribeMotion,readMotion,()=>true);
 const [visible,setVisible]=useState(()=>!document.hidden);
 const [inView,setInView]=useState(true);
 const root=useRef(null);
 useEffect(()=>{
   const sync=()=>setVisible(!document.hidden);
   document.addEventListener("visibilitychange",sync);
   const observer=typeof IntersectionObserver!=="undefined"&&root.current?new IntersectionObserver(([entry])=>setInView(entry.isIntersecting)):null;
   if(observer)observer.observe(root.current);
   return ()=>{observer?.disconnect();document.removeEventListener("visibilitychange",sync);};
 },[]);
 const artwork=getMotionArtwork(campaign);
 const [failedArtwork,setFailedArtwork]=useState(null);
 const artworkKey=artwork ? artwork.desktop+"|"+artwork.mobile : null;
 const active=campaign.isActive!==false;
 const enabled=campaign.animationPreset!=="NONE";
 const playing=active&&enabled&&!reduced&&visible&&inView;
 const entrance=(delay,x=0,y=12)=>playing?{initial:{opacity:0,x,y,scale:.94},animate:{opacity:1,x:0,y:0,scale:1},transition:{duration:.62,delay,ease:[.19,1,.22,1]}}:{initial:false,animate:{opacity:1,x:0,y:0,scale:1},transition:{duration:0}};
 return <div ref={root} className="bb-campaign-motion campaign-presentation campaign-placement-hero bb-campaign-artboard"
     data-motion-scene={scene.key} data-campaign-active={active} data-animation={enabled?"LAYERED":"NONE"}
     data-has-copy="true" data-placement="HERO" data-playing={playing}>
   <div className="bb-motion-background" aria-hidden="true"><div className="bb-motion-ring"/><div className="bb-motion-rays"/></div>
   <SceneAccents scene={scene} playing={playing}/>
   <div className="bb-motion-stage" aria-hidden="true" key={replayKey+":"+String(playing)}>
     <div className="bb-motion-plinth"/>
     {scene.key==="preorder"&&<motion.div className="bb-motion-calendar" {...entrance(.15,18)}><b>PLAN</b><span>✓</span></motion.div>}
     {scene.key==="combo"&&<motion.div className="bb-motion-ticket" {...entrance(.2,18)}>COMBO</motion.div>}
     {scene.key==="party"&&<motion.div className="bb-motion-ribbon" {...entrance(.2,18)}>CELEBRATE</motion.div>}
     {artwork && failedArtwork!==artworkKey ? <motion.div className="bb-motion-custom-art" {...entrance(.16,24,12)}>
       <picture><source media="(max-width: 639px)" srcSet={artwork.mobile}/><img src={artwork.desktop} alt="" decoding="async" draggable={false} loading={active?"eager":"lazy"} onError={()=>setFailedArtwork(artworkKey)}/></picture>
     </motion.div> : scene.art.map((dish,i)=><motion.div key={dish} className={"bb-motion-food bb-motion-food-"+dish+" bb-motion-food-"+i} {...entrance(.12+i*.18,i===0?24:-20,i===0?14:-12)} />)}
   </div>
   <div className="campaign-content bb-motion-copy" key={replayKey+":"+String(playing)}>
     <motion.span className="bb-motion-eyebrow" {...entrance(0)}>{scene.key==="preorder"?"PLAN AHEAD":scene.key==="combo"?"CHEF-CURATED":"FOR GROUPS"}</motion.span>
     <motion.h2 className="campaign-title" {...entrance(.12,-12)}>{campaign.title||scene.title}</motion.h2>
     <motion.p className="campaign-subtitle" {...entrance(.24)}>{campaign.subtitle||scene.subtitle}</motion.p>
     <motion.div className="bb-motion-cta-wrap" {...entrance(.36)}>
       <Button type="button" className="campaign-cta" onClick={()=>!preview&&active&&runCampaignAction(campaign,handlers)} tabIndex={active?0:-1} disabled={!active}>{campaign.ctaLabel||scene.ctaLabel}<CaretRightIcon weight="bold"/></Button>
     </motion.div>
   </div>
 </div>;
}
