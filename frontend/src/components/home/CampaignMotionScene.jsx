import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { CaretRightIcon } from "@phosphor-icons/react";
import { createSceneAnimation, getMotionArtwork, getSceneMotion, getBundledArtwork } from "./campaignScenes";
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

// Three original campaign environments rather than a recoloured shared backdrop.
// These are decorative, semantic-free layers behind the real headline and CTA.
function SceneBackdrop({scene}){
 return <div className="bb-motion-background" aria-hidden="true">
   {scene.layout==="breakfast-clock" ? <div className="bb-preorder-sunrise">
     <div className="bb-preorder-clock"><span/><i/><b/></div>
     <div className="bb-preorder-horizon"/>
   </div> : scene.layout==="menu-board" ? <div className="bb-combo-diner">
     <div className="bb-combo-menu-frame"/><div className="bb-combo-awning"/><div className="bb-combo-counter"/>
   </div> : <div className="bb-party-setting">
     <div className="bb-party-arch"/><div className="bb-party-lights">{Array.from({length:7},(_,i)=><span key={i}/>)}</div>
     <div className="bb-party-table"/>
   </div>}
 </div>;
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
 const customArtwork=getMotionArtwork(campaign);
 const bundledArtwork=getBundledArtwork(scene.key);
 const [failedArtwork,setFailedArtwork]=useState([]);
 const keyFor=art=>art?art.desktop+"|"+art.mobile:null;
 const customReady=customArtwork&&!failedArtwork.includes(keyFor(customArtwork));
 const bundledReady=bundledArtwork&&!failedArtwork.includes(keyFor(bundledArtwork));
 const artwork=customReady?customArtwork:bundledReady?bundledArtwork:null;
 const artworkKey=keyFor(artwork);
 const active=campaign.isActive!==false;
 const enabled=campaign.animationPreset!=="NONE";
 const playing=active&&enabled&&!reduced&&visible&&inView;
 const entrance=(layer,index=0)=>getSceneMotion(scene.key,layer,index,playing);
 return <div ref={root} className="bb-campaign-motion campaign-presentation campaign-placement-hero bb-campaign-artboard"
     data-motion-scene={scene.key} data-scene-layout={scene.layout} data-campaign-active={active} data-animation={enabled?"LAYERED":"NONE"}
     data-has-copy="true" data-placement="HERO" data-playing={playing}>
   <SceneBackdrop scene={scene}/>
   <div className="bb-motion-stage" aria-hidden="true" key={"stage:"+replayKey+":"+String(playing)}>
     <div className="bb-motion-plinth"/>
     <SceneAccents key={replayKey} scene={scene} playing={playing}/>
     {artwork ? <motion.div key={artworkKey} className="bb-motion-custom-art" data-artwork-source={customReady?"admin":"bundled"} {...entrance("food")}>
       <picture><source media="(max-width: 639px)" srcSet={artwork.mobile}/><img src={artwork.desktop} alt="" decoding="async" draggable={false} loading={active?"eager":"lazy"} onError={()=>setFailedArtwork(previous=>previous.includes(artworkKey)?previous:[...previous,artworkKey])}/></picture>
     </motion.div> : scene.art.map((dish,i)=><motion.div key={dish} className={"bb-motion-food bb-motion-food-"+dish+" bb-motion-food-"+i} {...entrance("food",i)} />)}
   </div>
   <div className="campaign-content bb-motion-copy" key={"copy:"+replayKey+":"+String(playing)}>
     <motion.span className="bb-motion-eyebrow" {...entrance("eyebrow")}>{scene.key==="preorder"?"PLAN AHEAD":scene.key==="combo"?"CHEF-CURATED":"FOR GROUPS"}</motion.span>
     <motion.h2 className="campaign-title" {...entrance("title")}>{campaign.title||scene.title}</motion.h2>
     <motion.p className="campaign-subtitle" {...entrance("subtitle")}>{campaign.subtitle||scene.subtitle}</motion.p>
     <motion.div className="bb-motion-cta-wrap" {...entrance("cta")}>
       <Button type="button" className="campaign-cta" onClick={()=>!preview&&active&&runCampaignAction(campaign,handlers)} tabIndex={active?0:-1} disabled={!active}>{campaign.ctaLabel||scene.ctaLabel}<CaretRightIcon weight="bold"/></Button>
     </motion.div>
   </div>
 </div>;
}
