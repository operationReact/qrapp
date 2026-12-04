import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, BookOpen, Info, Pause, Play } from "lucide-react";
import { BRO_BITES, indiaDayIndex, nextStory, readingTimeMs } from "@/lib/broBites";
import "../../styles/bro-bites.css";

function StoryPhoto({ story, eager=false }) {
  const [failed,setFailed]=useState(false);
  return <div className="bb-bites-photo">
    {!failed ? <img src={story.image} alt={story.imageAlt} loading={eager?"eager":"lazy"} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/> : <span className="bb-bites-photo-fallback"><BookOpen size={24} aria-hidden="true"/> Indian culinary heritage</span>}
  </div>;
}
export default function BroBites({ variant="login" }) {
  const [index,setIndex]=useState(()=>indiaDayIndex());
  const [playing,setPlaying]=useState(()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hover,setHover]=useState(false);
  const [focused,setFocused]=useState(false);
  const [credits,setCredits]=useState(false);
  const [visible,setVisible]=useState(false);
  const [pageVisible,setPageVisible]=useState(()=>!document.hidden);
  const [touching,setTouching]=useState(false);
  const root=useRef(null);
  const touch=useRef(null);
  const story=BRO_BITES[index];
  const duration=readingTimeMs(story);
  const rotating=playing&&!hover&&!focused&&!credits&&visible&&pageVisible&&!touching;
  function move(direction){setCredits(false);setIndex(i=>nextStory(i,direction));}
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
    const timer=window.setTimeout(()=>setIndex(i=>nextStory(i,1)),duration);
    return ()=>window.clearTimeout(timer);
  },[rotating,index,duration]);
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
    <div className="bb-bites-scene" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={()=>{touch.current=null;setTouching(false);}}>
      <article className="bb-bites-preview" key={story.id} aria-live="off" data-story-id={story.id} data-reading-ms={duration}>
        <StoryPhoto story={story} eager={variant==="login"}/>
        <div className="bb-bites-scene-shade" aria-hidden="true"/>
        <div className="bb-bites-inline-copy">
          <p className="bb-bites-edition"><span aria-hidden="true"/> INDIA, ONE BITE AT A TIME</p>
          <div className="bb-bites-preview-copy">
            <p className="bb-bites-kicker">{story.category}</p>
            <h2 className="bb-bites-display">Did you know?</h2>
            <p className="bb-bites-inline-fact">{story.fact}</p>
          </div>
        </div>
      </article>
      <div className="bb-bites-nav">
        <button type="button" aria-label={playing?"Pause food stories":"Play food stories"} onClick={()=>setPlaying(v=>!v)}>{playing?<Pause size={17}/>:<Play size={17}/>}</button>
        <div className="bb-bites-progress" aria-hidden="true"><span key={story.id+":"+rotating} className={rotating?"is-running":""} style={{"--bb-reading-time":duration+"ms"}}/></div>
        <button type="button" aria-label="Previous food story" onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
        <span className="bb-bites-count">{String(index+1).padStart(2,"0")} / {String(BRO_BITES.length).padStart(2,"0")}</span>
        <button type="button" aria-label="Next food story" onClick={()=>move(1)}><ChevronRight size={20}/></button>
      </div>
    </div>
    <div className="bb-bites-meta"><span>Bro Bites · Indian food stories</span><details className="bb-bites-credits" open={credits} onToggle={e=>setCredits(e.currentTarget.open)}>
      <summary><Info size={13} aria-hidden="true"/> Sources & credits</summary>
      <div className="bb-bites-credits-body">
        <span>Photo: <a href={story.photoPage} target="_blank" rel="noreferrer">{story.photoAuthor}</a> · <a href={story.licenseUrl} target="_blank" rel="noreferrer">{story.license}</a> · cropped display.</span>
        <a href={story.source} target="_blank" rel="noreferrer">Read more: {story.sourceLabel}</a>
      </div>
    </details></div>
  </section>;
}
