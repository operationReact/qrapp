import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, BookOpen, Info, Pause, Play } from "lucide-react";
import { BRO_BITES, storyOrder, recordStory, nextStory, readingTimeMs } from "@/lib/broBites";
import "../../styles/bro-bites.css";

function StoryPhoto({ story, eager=false }) {
  const [failed,setFailed]=useState(false);
  return <div className="bb-bites-photo">
    {!failed ? <img src={story.image} alt={story.imageAlt} loading={eager?"eager":"lazy"} decoding="async" referrerPolicy="no-referrer" style={{objectPosition:story.imagePosition || "center 50%"}} onError={()=>setFailed(true)}/> : <span className="bb-bites-photo-fallback"><BookOpen size={24} aria-hidden="true"/> Indian culinary heritage</span>}
  </div>;
}
const LOGIN_QUESTIONS = {
  "harappa": "What did a 4,000-year-old cooking pot reveal?",
  "samosa": "What was inside a samosa before potatoes?",
  "pepper": "Which Indian spice was traded for gold?",
  "chilli": "When did chillies arrive in India?",
  "haleem": "How did Hyderabad Haleem make history?",
  "flavour": "What makes Indian flavour combinations unusual?",
  "puri": "How do the kitchens at Puri cook in stacked pots?",
  "cashew": "Where did kaju originally come from?",
  "sugar": "How did sugar get its name?",
  "assamtea": "Could tea leaves be eaten instead of brewed?",
  "darjeeling": "Which tea earned India's first GI registration?",
  "pineapple": "How did pineapples reach India?",
  "mulligatawny": "How did an Indian soup get its unusual name?"
};
const HISTORY_KEY = "bb-bites-viewed-v1";
function readHistory(){try{const v=JSON.parse(localStorage.getItem(HISTORY_KEY)||"[]");return Array.isArray(v)?v:[];}catch{return [];}}
function StoryCopy({story,measure=false}){return <div className={"bb-bites-preview-copy"+(measure?" bb-bites-measure":"")} aria-hidden={measure?true:undefined}>
  <p className="bb-bites-kicker">BRO BITES <span aria-hidden="true">·</span> {story.category}</p>
  <h2 className="bb-bites-display">{story.title}</h2>
  <p className="bb-bites-inline-fact">{story.fact}</p>
</div>;}
export default function BroBites({ variant="login" }) {
  const [order]=useState(()=>storyOrder(BRO_BITES,readHistory()));
  const [index,setIndex]=useState(0);
  const [revealed,setRevealed]=useState(false);
  const [playing,setPlaying]=useState(()=>variant!=="login"&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hover,setHover]=useState(false);
  const [focused,setFocused]=useState(false);
  const [credits,setCredits]=useState(false);
  const [visible,setVisible]=useState(false);
  const [pageVisible,setPageVisible]=useState(()=>!document.hidden);
  const [touching,setTouching]=useState(false);
  const root=useRef(null);
  const touch=useRef(null);
  const story=order[index];
  const duration=readingTimeMs(story);
  const rotating=playing&&!hover&&!focused&&!credits&&visible&&pageVisible&&!touching;
  function move(direction){setRevealed(false);setCredits(false);setIndex(i=>nextStory(i,direction,order.length));}
  useEffect(()=>{
    const update=()=>setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange",update);
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduced=e=>{if(e.matches)setPlaying(false);};
    media.addEventListener("change",reduced);
    if(!("IntersectionObserver" in window)){setVisible(true);return ()=>{document.removeEventListener("visibilitychange",update);media.removeEventListener("change",reduced);};}
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting&&entry.intersectionRatio>=.5),{threshold:[0,.5,1]});
    observer.observe(root.current);
    return ()=>{observer.disconnect();document.removeEventListener("visibilitychange",update);media.removeEventListener("change",reduced);};
  },[]);
  useEffect(()=>{
    if(!rotating)return;
    const timer=window.setTimeout(()=>setIndex(i=>nextStory(i,1,order.length)),duration);
    return ()=>window.clearTimeout(timer);
  },[rotating,index,duration,order.length]);
  useEffect(()=>{
    if(!visible||!pageVisible||(variant==="login"&&!revealed))return;
    const timer=window.setTimeout(()=>{try{localStorage.setItem(HISTORY_KEY,JSON.stringify(recordStory(readHistory(),story.id)));}catch{/* storage unavailable */}},1500);
    return ()=>window.clearTimeout(timer);
  },[visible,pageVisible,story.id,variant,revealed]);
  function onTouchStart(e){setTouching(true);touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}
  function onTouchEnd(e){
    setTouching(false);
    if(!touch.current)return;
    const dx=e.changedTouches[0].clientX-touch.current.x,dy=e.changedTouches[0].clientY-touch.current.y;
    touch.current=null;
    if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4)move(dx<0?1:-1);
  }
  return <section ref={root} className={"bb-bites bb-bites--"+variant} aria-label="Bro Bites food discovery"
    onPointerEnter={e=>{if(e.pointerType==="mouse")setHover(true);}} onPointerLeave={()=>setHover(false)}
    onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
    {variant === "login" && <header className="bb-did-you-know-heading"><div className="bb-dyk-icon"><BookOpen size={20} strokeWidth={1.7} aria-hidden="true"/></div><div><h2>Bro Bites</h2><p>Discover India's food stories.</p></div><span className="bb-discovery-edition">FOOD<br/>CULTURE</span></header>}
    <div className="bb-bites-scene" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={()=>{touch.current=null;setTouching(false);}}>
      <article className="bb-bites-preview" aria-live="off" data-story-id={story.id} data-reading-ms={duration}>
        {variant === "login" ? (
          <div className="bb-dyk-story bb-discovery-story" key={story.id}>
            <StoryPhoto story={story} eager />
            <div className="bb-discovery-copy">
              <p className="bb-bites-kicker">{story.category}</p>
              <h3 className="bb-bites-display">{LOGIN_QUESTIONS[story.id] || story.title}</h3>
              {revealed && <p id="bb-discovery-answer" className="bb-bites-inline-fact" role="status">{story.fact}</p>}
              <button className="bb-discovery-reveal" type="button" aria-expanded={revealed} aria-controls={revealed?"bb-discovery-answer":undefined} onClick={()=>setRevealed(v=>!v)}>{revealed?"Hide the answer":"Reveal the answer"} <ChevronRight size={16} aria-hidden="true"/></button>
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
      <div className="bb-bites-nav">
        {variant!=="login" && <><button type="button" aria-label={playing?"Pause food stories":"Play food stories"} onClick={()=>setPlaying(v=>!v)}>{playing?<Pause size={17}/>:<Play size={17}/>}</button>
        <div className="bb-bites-progress" aria-hidden="true"><span key={story.id+":"+rotating} className={rotating?"is-running":""} style={{"--bb-reading-time":duration+"ms"}}/></div></>}
        <button type="button" aria-label="Previous food story" onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
        <div className="bb-bites-position"><span className="bb-bites-count" aria-live="polite">{String(index+1).padStart(2,"0")} / {String(order.length).padStart(2,"0")}</span>{variant==="login"&&<div className="bb-bites-story-track" aria-hidden="true">{order.map((entry,i)=><span key={entry.id} data-current={i===index} />)}</div>}</div>
        <button type="button" aria-label="Next food story" onClick={()=>move(1)}><ChevronRight size={20}/></button>
      </div>
    </div>
    <div className="bb-bites-meta">{variant !== "login" && <span>India, one bite at a time</span>}<details className="bb-bites-credits" open={credits} onToggle={e=>setCredits(e.currentTarget.open)}>
      <summary><Info size={13} aria-hidden="true"/> Sources & credits</summary>
      <div className="bb-bites-credits-body">
        <span>Photo: <a href={story.photoPage} target="_blank" rel="noreferrer">{story.photoAuthor}</a> · <a href={story.licenseUrl} target="_blank" rel="noreferrer">{story.license}</a> · cropped display.</span>
        <a href={story.source} target="_blank" rel="noreferrer">Read more: {story.sourceLabel}</a>
      </div>
    </details></div>
  </section>;
}
