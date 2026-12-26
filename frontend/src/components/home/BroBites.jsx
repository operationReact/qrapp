import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, BookOpen, Info, Pause, Play } from "lucide-react";
import { BRO_BITES, storyOrder, recordStory, nextStory, readingTimeMs } from "@/lib/broBites";
import "../../styles/bro-bites.css";

const PREMIUM_ART = Object.freeze({
  harappa:"Ancient clay cooking pot, brinjals, ginger and turmeric",
  samosa:"Golden samosas with chutney in a royal-kitchen-inspired scene",
  pepper:"Black peppercorns, historic coins and a trading port",
  chilli:"Red and green chillies beside an illustrative maritime map",
  haleem:"A bowl of haleem with Hyderabad-inspired architecture",
  flavour:"Colourful spices arranged in spoons",
  puri:"Stacked earthen cooking pots over wood fires",
  cashew:"Cashew apples and nuts in a Goa-inspired landscape",
  sugar:"Sugarcane and golden jaggery",
  assamtea:"Fresh tea leaves and a bowl of tea-leaf pickle",
  darjeeling:"A steaming glass of amber tea and loose tea leaves",
  pineapple:"Pineapple beside an illustrated historic trading harbour",
  mulligatawny:"A bowl of pepper broth with herbs and peppercorns"
});
function StoryPhoto({ story, eager=false, premium=false, onArtworkLoad }) {
  const [failed,setFailed]=useState(false);
  const [artFailed,setArtFailed]=useState(false);
  const illustrated=premium && Boolean(PREMIUM_ART[story.id]) && !artFailed;
  const src=illustrated ? "/premium-artwork/"+story.id+".webp" : story.image;
  return <div className="bb-bites-photo">
    {!failed ? <img key={src} src={src} alt={illustrated?PREMIUM_ART[story.id]:story.imageAlt} loading={eager?"eager":"lazy"} decoding="async" referrerPolicy="no-referrer" style={{objectPosition:illustrated?"center":story.imagePosition || "center 50%"}} onLoad={()=>{if(illustrated)onArtworkLoad?.(story.id);}} onError={()=>{if(illustrated){setArtFailed(true);onArtworkLoad?.(null);}else setFailed(true);}}/> : <span className="bb-bites-photo-fallback"><BookOpen size={24} aria-hidden="true"/> Indian culinary heritage</span>}
  </div>;
}
const HISTORY_KEY = "bb-bites-viewed-v1";
function readHistory(){try{const v=JSON.parse(localStorage.getItem(HISTORY_KEY)||"[]");return Array.isArray(v)?v:[];}catch{return [];}}
function StoryCopy({story,measure=false}){return <div className={"bb-bites-preview-copy"+(measure?" bb-bites-measure":"")} aria-hidden={measure?true:undefined}>
  <p className="bb-bites-kicker">BRO BITES <span aria-hidden="true">·</span> {story.category}</p>
  <h2 className="bb-bites-display">{story.title}</h2>
  <p className="bb-bites-inline-fact">{story.fact}</p>
</div>;}
export default function BroBites({ variant="login", foodMotionPaused=false, onFoodMotionChange }) {
  const [order]=useState(()=>storyOrder(BRO_BITES,readHistory()));
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hover,setHover]=useState(false);
  const [focused,setFocused]=useState(false);
  const [credits,setCredits]=useState(false);
  const [artworkLoadedFor,setArtworkLoadedFor]=useState(null);
  const [visible,setVisible]=useState(false);
  const [pageVisible,setPageVisible]=useState(()=>!document.hidden);
  const [touching,setTouching]=useState(false);
  const root=useRef(null);
  const touch=useRef(null);
  const story=order[index];
  const duration=readingTimeMs(story);
  const rotating=playing&&!hover&&!focused&&!credits&&visible&&pageVisible&&!touching;
  function move(direction){setCredits(false);setIndex(i=>nextStory(i,direction,order.length));}
  useEffect(()=>{
    const update=()=>setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange",update);
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduced=e=>{if(e.matches)setPlaying(false);};
    media.addEventListener("change",reduced);
    if(!("IntersectionObserver" in window)){setVisible(true);return ()=>{document.removeEventListener("visibilitychange",update);media.removeEventListener("change",reduced);};}
    const observer=new IntersectionObserver((entries) => setVisible(entries.at(-1).isIntersecting&&entries.at(-1).intersectionRatio>=.5),{threshold:[0,.5,1]});
    observer.observe(root.current);
    return ()=>{observer.disconnect();document.removeEventListener("visibilitychange",update);media.removeEventListener("change",reduced);};
  },[]);
  useEffect(()=>{
    if(!rotating)return;
    const timer=window.setTimeout(()=>setIndex(i=>nextStory(i,1,order.length)),duration);
    return ()=>window.clearTimeout(timer);
  },[rotating,index,duration,order.length]);
  useEffect(()=>{
    if(!visible||!pageVisible)return;
    const timer=window.setTimeout(()=>{try{localStorage.setItem(HISTORY_KEY,JSON.stringify(recordStory(readHistory(),story.id)));}catch{/* storage unavailable */}},1500);
    return ()=>window.clearTimeout(timer);
  },[visible,pageVisible,story.id]);
  function onTouchStart(e){setTouching(true);touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}
  function onTouchEnd(e){
    setTouching(false);
    if(!touch.current)return;
    const dx=e.changedTouches[0].clientX-touch.current.x,dy=e.changedTouches[0].clientY-touch.current.y;
    touch.current=null;
    if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4)move(dx<0?1:-1);
  }
  const navigation = (<div className="bb-bites-nav">
        {variant!=="login" && <><button type="button" aria-label={playing?"Pause food stories":"Play food stories"} onClick={()=>setPlaying(v=>!v)}>{playing?<Pause size={17}/>:<Play size={17}/>}</button>
        <div className="bb-bites-progress" aria-hidden="true"><span key={story.id+":"+rotating} className={rotating?"is-running":""} style={{"--bb-reading-time":duration+"ms"}}/></div></>}
        <button type="button" aria-label="Previous food story" onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
        {variant==="login" && <span className="bb-discovery-count" aria-live="polite">{String(index+1).padStart(2,"0")} / {String(order.length).padStart(2,"0")}</span>}
        {variant!=="login" && <span className="bb-bites-count" aria-live="polite">{String(index+1).padStart(2,"0")} / {String(order.length).padStart(2,"0")}</span>}
        <button type="button" aria-label="Next food story" onClick={()=>move(1)}><ChevronRight size={20}/></button>
      </div>);
  const metadata = (<div className="bb-bites-meta">{variant === "login" ? <details className="bb-motion-settings">
      <summary>Motion settings</summary>
      <div className="bb-motion-options">
        {onFoodMotionChange && <label><input type="checkbox" checked={!foodMotionPaused} onChange={e=>onFoodMotionChange(!e.target.checked)} /> Food animations</label>}
        <label><input type="checkbox" checked={playing} onChange={e=>setPlaying(e.target.checked)} /> Automatic stories</label>
        <small>Device reduced-motion preferences take priority for food animations.</small>
      </div>
    </details> : <span>India, one bite at a time</span>}<details className="bb-bites-credits" open={credits} onToggle={e=>setCredits(e.currentTarget.open)}>
      <summary><Info size={13} aria-hidden="true"/> Sources & credits</summary>
      <div className="bb-bites-credits-body">
        {variant==="login" && artworkLoadedFor===story.id ? <span>Artwork: AI-generated editorial illustration for Bro &amp; Bro; illustrative, not documentary.</span> : <span>Photo: <a href={story.photoPage} target="_blank" rel="noreferrer">{story.photoAuthor}</a> · <a href={story.licenseUrl} target="_blank" rel="noreferrer">{story.license}</a> · cropped display.</span>}
        <a href={story.source} target="_blank" rel="noreferrer">Read more: {story.sourceLabel}</a>
      </div>
    </details></div>);
  return <section ref={root} className={"bb-bites bb-bites--"+variant} aria-label={variant === "login" ? "Did you know? Food stories" : "Bro Bites food discovery"}
    onPointerEnter={e=>{if(e.pointerType==="mouse")setHover(true);}} onPointerLeave={()=>setHover(false)}
    onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>

    <div className="bb-bites-scene" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={()=>{touch.current=null;setTouching(false);}}>
      <article className="bb-bites-preview" aria-live="off" data-story-id={story.id} data-reading-ms={duration}>
        {variant === "login" ? (
          <div className="bb-dyk-story bb-discovery-story" key={story.id}>
            <StoryPhoto story={story} eager premium onArtworkLoad={setArtworkLoadedFor} />
            <div className="bb-discovery-copy">
              <h2 className="bb-discovery-label">Did you know?</h2>
              <p className="bb-bites-kicker">{story.category}</p>
              <h3 className="bb-bites-display">{story.title}</h3>
              <p className="bb-bites-inline-fact">{story.fact}</p>
            </div>
          </div>
        ) : (
          <>
            <StoryPhoto key={story.id} story={story}/>
            <div className="bb-bites-scene-shade" aria-hidden="true"/>
            <div className="bb-bites-inline-copy">
              {BRO_BITES.map(s=><StoryCopy key={"measure-"+s.id} story={s} measure/>)}
              <StoryCopy key={story.id} story={story}/>
            </div>
          </>
        )}
      </article>
      {variant==="login" ? <div className="bb-entry-discovery-tools">
        <details className="bb-entry-story-options">
          <summary>Story options</summary>
          {metadata}
        </details>
        {navigation}
      </div> : navigation}
    </div>
    {variant!=="login" && metadata}
  </section>;
}
