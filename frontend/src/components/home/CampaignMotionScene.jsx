import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { CaretRightIcon } from "@phosphor-icons/react";
import { createSceneAnimation, getMotionArtwork, getSceneMotion, getBundledArtwork, getCelebrationEnvironment, getGoldenComboArtwork } from "./campaignScenes";
import PreOrderCalendarHero from "./PreOrderCalendarHero";
import GoldenComboScene from "./GoldenComboScene";
import HeroShow from "./HeroShow";
import WallHero from "./WallHero";
import PartyCelebrationLayers, { PartyBanquetDepth } from "./PartyCelebrationLayers";
import { runCampaignAction } from "./campaignActions";
import { resolveCreative } from "./campaignCreatives";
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
   // A busy phone hands over "off screen" and "back on screen" together: the last one is how things stand now.
   const observer=typeof IntersectionObserver!=="undefined"&&root.current?new IntersectionObserver((entries) => setInView(entries.at(-1).isIntersecting)):null;
   if(observer)observer.observe(root.current);
   return ()=>{observer?.disconnect();document.removeEventListener("visibilitychange",sync);};
 },[]);
 const customArtwork=getMotionArtwork(campaign);
 const bundledArtwork=getBundledArtwork(scene.key);
 const [failedArtwork,setFailedArtwork]=useState([]);
 const keyFor=art=>art?art.desktop+"|"+art.mobile:null;
 const customReady=customArtwork&&!failedArtwork.includes(keyFor(customArtwork));
 const bundledReady=bundledArtwork&&!failedArtwork.includes(keyFor(bundledArtwork));
 const environment=scene.key==="party"?getCelebrationEnvironment():null;
 const environmentReady=Boolean(environment&&!customReady&&!failedArtwork.includes(keyFor(environment)));
 // Keep the reviewed full banquet as the primary creative; animated platter is only a fallback.
 const celebration=scene.key==="party"&&!customReady&&!environmentReady&&bundledReady;
 const artwork=customReady?customArtwork:environmentReady?environment:bundledReady?bundledArtwork:null;
 const artworkKey=keyFor(artwork);
 const [showFailed,setShowFailed]=useState(false);
 const [goldenFailed,setGoldenFailed]=useState(false);
 const golden=scene.key==="combo"&&!customReady&&!goldenFailed;
 const active=campaign.isActive!==false;
 const enabled=campaign.animationPreset!=="NONE";
 const playing=active&&enabled&&!reduced&&visible&&inView;
 if(scene.key==="preorder") return <PreOrderCalendarHero rootRef={root} active={active} playing={playing} enabled={enabled} replayKey={replayKey} subtitle={campaign.subtitle} onAction={()=>!preview&&active&&runCampaignAction(campaign,handlers)}/>;
 if(scene.key==="wall") return <WallHero rootRef={root} active={active} playing={playing} enabled={enabled} replayKey={replayKey} onWall={()=>!preview&&active&&runCampaignAction(campaign,handlers)} onParty={()=>!preview&&active&&handlers?.openPartyOrder?.()}/>;
 // Party and Combo play their own show. An admin's own artwork, or a picture
 // that fails to load, falls back to the layered scene below.
 if(!customReady&&!showFailed&&(scene.key==="party"||scene.key==="combo")) return <HeroShow kind={scene.key} rootRef={root} active={active} playing={playing} enabled={enabled} replayKey={replayKey} title={campaign.title||scene.title} subtitle={campaign.subtitle||scene.subtitle} ctaLabel={campaign.ctaLabel||scene.ctaLabel} onAction={()=>!preview&&active&&runCampaignAction(campaign,handlers)} onArtworkError={()=>setShowFailed(true)}/>;
 const entrance=(layer,index=0)=>getSceneMotion(scene.key,layer,index,playing);
 const Creative=resolveCreative(scene.layout);
 const stage=<div className="bb-motion-stage" aria-hidden="true" key={"stage:"+replayKey+":"+String(playing)}>
     <div className="bb-motion-plinth"/>
     <SceneAccents key={replayKey} scene={scene} playing={playing}/>
     {golden ? <GoldenComboScene playing={playing} artwork={getGoldenComboArtwork()} onArtworkError={()=>setGoldenFailed(true)}/> : artwork ? <motion.div key={artworkKey} className="bb-motion-custom-art" data-artwork-source={customReady?"admin":"bundled"} {...(environmentReady?{initial:false,animate:{opacity:1,scale:1,x:0,y:0,rotate:0}}:entrance("food"))}>
       {scene.key==="combo"&&!customReady?<img className="bb-combo-meal-image" src={artwork.desktop} alt="" decoding="sync" draggable={false} loading="eager" onError={()=>setFailedArtwork(previous=>previous.includes(artworkKey)?previous:[...previous,artworkKey])}/>:<picture><source media="(max-width: 639px)" srcSet={artwork.mobile}/><img src={artwork.desktop} alt="" decoding="async" draggable={false} loading={active?"eager":"lazy"} onError={()=>setFailedArtwork(previous=>previous.includes(artworkKey)?previous:[...previous,artworkKey])}/></picture>}
     </motion.div> : scene.art.map((dish,i)=><motion.div key={dish} className={"bb-motion-food bb-motion-food-"+dish+" bb-motion-food-"+i} {...entrance("food",i)} />)}
     {environmentReady&&<PartyBanquetDepth playing={playing}/>}
     {environmentReady&&<div className="bb-party-signboard" aria-hidden="true">
       <svg viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="1.1"><circle cx="10" cy="4" r="2.5"/><circle cx="3.5" cy="5" r="2"/><circle cx="16.5" cy="5" r="2"/><path d="M5 13v-2a5 5 0 0 1 10 0v2zM1 13v-2a3 3 0 0 1 4-3m14 5v-2a3 3 0 0 0-4-3"/></svg>
       <span>Celebrations</span><span>Office gatherings</span><span>Group orders</span>
     </div>}
   </div>;
 // Reusable live slots. Each creative owns its DOM and spatial composition;
 // the engine owns safe artwork loading, animation lifecycle and order actions.
 const slots={
   artwork:stage,
   partyEnvironment:environmentReady,
   eyebrow:label=><motion.span className="bb-motion-eyebrow" {...entrance("eyebrow")}>{label}</motion.span>,
   title:scene.key==="combo"?<h2 className="campaign-title bb-combo-title" aria-label="Combo Deals">
     {["Combo","Deals"].map((word,i)=><motion.span key={word} className="bb-combo-word"
       initial={playing?{opacity:0,y:12,clipPath:"inset(0 0 100% 0)"}:false}
       animate={{opacity:1,y:0,clipPath:"inset(0 0 0% 0)"}}
       transition={playing?{duration:.42,delay:.04+i*.15,ease:[.22,1,.36,1]}:{duration:0}}>{word}</motion.span>)}
   </h2>:<motion.h2 className="campaign-title" {...entrance("title")}>{campaign.title||scene.title}</motion.h2>,
   subtitle:<motion.p className="campaign-subtitle" {...entrance("subtitle")}>{campaign.subtitle||scene.subtitle}</motion.p>,
   action:<motion.div className="bb-motion-cta-wrap" {...entrance("cta")}>
     <Button type="button" className="campaign-cta" onClick={()=>!preview&&active&&runCampaignAction(campaign,handlers)} tabIndex={active?0:-1} disabled={!active}>{campaign.ctaLabel||scene.ctaLabel}<CaretRightIcon weight="bold"/></Button>
   </motion.div>,
 };
 return <div ref={root} className="bb-campaign-motion campaign-presentation campaign-placement-hero bb-campaign-artboard"
     data-motion-scene={scene.key} data-party-artwork={scene.key==="party"?(celebration?"celebration":environmentReady?"environment":"foreground"):undefined} data-scene-layout={scene.layout} data-campaign-active={active} data-animation={enabled?"LAYERED":"NONE"}
     data-has-copy="true" data-placement="HERO" data-playing={playing}>
   <Creative key={replayKey} {...slots}/>
   {celebration&&<PartyCelebrationLayers key={"celebrate:"+replayKey+":"+playing} playing={playing}/> }
 </div>;
}
