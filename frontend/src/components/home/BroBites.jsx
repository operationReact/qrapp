import { useEffect, useRef, useState, useId } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, X, Heart, BookOpen, Info } from "lucide-react";
import { BRO_BITES, indiaDayIndex, nextStory } from "@/lib/broBites";
import "../../styles/bro-bites.css";

function StoryPhoto({ story, eager=false }) {
  const [failed,setFailed]=useState(false);
  return <div className="bb-bites-photo">
    {!failed ? <img src={story.image} alt={story.imageAlt} loading={eager?"eager":"lazy"} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/> : <span className="bb-bites-photo-fallback"><BookOpen size={30} aria-hidden="true"/> Indian culinary heritage</span>}
  </div>;
}
function Credits({story,withSource=false}) {
  return <details className="bb-bites-credits">
    <summary><Info size={13} aria-hidden="true"/> {withSource?"Sources & photo credits":"Photo credits"}</summary>
    <div className="bb-bites-credits-body">
      <span>Photo: <a href={story.photoPage} target="_blank" rel="noreferrer">{story.photoAuthor}</a> · <a href={story.licenseUrl} target="_blank" rel="noreferrer">{story.license}</a> · cropped display.</span>
      {withSource && <a href={story.source} target="_blank" rel="noreferrer">Read more: {story.sourceLabel}</a>}
    </div>
  </details>;
}
function readSaved() {
  try { const data=JSON.parse(localStorage.getItem("bb-bites-saved-v1")||"[]"); return Array.isArray(data)?data.filter(x=>BRO_BITES.some(s=>s.id===x)):[]; } catch {return [];}
}
export default function BroBites({ variant="login" }) {
  const [index,setIndex]=useState(()=>indiaDayIndex());
  const [open,setOpen]=useState(false);
  const [revealed,setRevealed]=useState(false);
  const [saved,setSaved]=useState(readSaved);
  const dialog=useRef(null);
  const trigger=useRef(null);
  const touch=useRef(null);
  const swiped=useRef(false);
  const headingId=useId();
  const story=BRO_BITES[index];
  function move(direction){setIndex(i=>nextStory(i,direction));setRevealed(false);}
  function close(){setOpen(false);}
  useEffect(()=>{
    const node=dialog.current;
    if(open && node && !node.open) node.showModal();
    if(!open && node?.open) node.close();
  },[open]);
  function toggleSave(){
    const next=saved.includes(story.id)?saved.filter(id=>id!==story.id):[...saved,story.id];
    setSaved(next);
    try{localStorage.setItem("bb-bites-saved-v1",JSON.stringify(next));}catch{/* storage optional */}
  }
  function onTouchStart(e){swiped.current=false;touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}
  function onTouchEnd(e){
    if(!touch.current)return;
    const dx=e.changedTouches[0].clientX-touch.current.x,dy=e.changedTouches[0].clientY-touch.current.y;
    touch.current=null;
    if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4){swiped.current=true;move(dx<0?1:-1);}
  }
  function openStory(e){if(swiped.current&&e.detail!==0){swiped.current=false;return;}setRevealed(false);setOpen(true);}
  return <section className={"bb-bites bb-bites--"+variant} aria-label="Bro Bites food discovery">
    <div className="bb-bites-scene" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="bb-bites-preview" key={story.id}>
        <StoryPhoto story={story} eager={variant==="login"}/>
        <div className="bb-bites-scene-shade" aria-hidden="true"/>
        <button ref={trigger} type="button" className="bb-bites-open" onClick={openStory} aria-label={"Discover: "+story.title}>
          <span className="bb-bites-edition"><span aria-hidden="true"/> INDIA, ONE BITE AT A TIME</span>
          <span className="bb-bites-preview-copy">
            <span className="bb-bites-kicker">{story.category}</span>
            <span className="bb-bites-display">{story.title}</span>
            <span className="bb-bites-discover"><span>Did you know?</span><ArrowRight size={19} aria-hidden="true"/></span>
          </span>
        </button>
      </div>
      <div className="bb-bites-nav">
        <button type="button" aria-label="Previous food story" onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
        <span className="bb-bites-count" aria-live="polite">{String(index+1).padStart(2,"0")} <span>/</span> {String(BRO_BITES.length).padStart(2,"0")}</span>
        <button type="button" aria-label="Next food story" onClick={()=>move(1)}><ChevronRight size={20}/></button>
      </div>
    </div>
    <div className="bb-bites-meta"><span>Bro Bites · Indian food stories</span><Credits story={story} key={story.id}/></div>
    <dialog ref={dialog} className="bb-bites-reader" aria-labelledby={headingId} onCancel={e=>{e.preventDefault();close();}} onClose={()=>{setOpen(false);trigger.current?.focus();}} onClick={e=>{if(e.target===dialog.current)close();}}>
      {open && <div className="bb-bites-reader-inner" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="bb-bites-reader-top"><span>India, one bite at a time</span><button type="button" aria-label="Save food story" aria-pressed={saved.includes(story.id)} onClick={toggleSave}><Heart size={21} fill={saved.includes(story.id)?"#e51d31":"none"}/></button><button type="button" aria-label="Close food discovery" onClick={close}><X size={23}/></button></div>
        <div className="bb-bites-reader-story" key={story.id}>
          <StoryPhoto story={story}/>
          <div className="bb-bites-reader-copy">
            <p className="bb-bites-kicker">{story.category}</p>
            <h2 id={headingId}>{story.title}</h2>
            <div className="bb-bites-fact" aria-live="polite">
              <p>{story.teaser}</p>
              {revealed ? <p className="bb-bites-answer">{story.explanation}</p> : <button type="button" className="bb-bites-reveal" onClick={()=>setRevealed(true)}>Discover the tradition <ArrowRight size={16}/></button>}
            </div>
            <Credits story={story} withSource/>
          </div>
        </div>
        <div className="bb-bites-reader-bottom"><button type="button" onClick={()=>move(-1)} aria-label="Previous story in reader"><ChevronLeft size={19}/> Previous</button><span>{index+1} / {BRO_BITES.length}</span><button type="button" onClick={()=>move(1)} aria-label="Next story in reader">Next story <ArrowRight size={19}/></button></div>
      </div>}
    </dialog>
  </section>;
}
