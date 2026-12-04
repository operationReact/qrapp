import { useEffect, useRef, useState, useId } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, X, Check, Lightbulb, Heart, BookOpen } from "lucide-react";
import { BRO_BITES, indiaDayIndex, nextStory } from "@/lib/broBites";
import "../../styles/bro-bites.css";

function StoryPhoto({ story }) {
  const [failed,setFailed]=useState(false);
  return <div className="bb-bites-photo">
    {!failed ? <img src={story.image} alt={story.imageAlt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/> : <span className="bb-bites-photo-fallback"><BookOpen size={28} aria-hidden="true"/> Food discovery</span>}
    {!failed && <span className="bb-bites-credit"><a href={story.photoPage} target="_blank" rel="noreferrer">{story.photoAuthor}</a> · <a href={story.licenseUrl} target="_blank" rel="noreferrer">{story.license}</a> · cropped display</span>}
  </div>;
}
function readSaved() {
  try { const data=JSON.parse(localStorage.getItem("bb-bites-saved-v1")||"[]"); return Array.isArray(data)?data.filter(x=>typeof x==="string"):[]; } catch {return [];}
}
export default function BroBites({ variant="login" }) {
  const [index,setIndex]=useState(()=>indiaDayIndex());
  const [open,setOpen]=useState(false);
  const [answer,setAnswer]=useState(null);
  const [saved,setSaved]=useState(readSaved);
  const dialog=useRef(null);
  const trigger=useRef(null);
  const touch=useRef(null);
  const headingId=useId();
  const story=BRO_BITES[index];
  const revealed=answer!==null;
  function move(direction){setIndex(i=>nextStory(i,direction));setAnswer(null);}
  function select(i){setIndex(i);setAnswer(null);}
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
  function onTouchStart(e){touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}
  function onTouchEnd(e){
    if(!touch.current)return;
    const dx=e.changedTouches[0].clientX-touch.current.x,dy=e.changedTouches[0].clientY-touch.current.y;
    touch.current=null;
    if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4)move(dx<0?1:-1);
  }
  return <section className={"bb-bites bb-bites--"+variant} aria-label="Bro Bites food discovery">
    <div className="bb-bites-heading">
      <div><h2>bro<span>bites.</span></h2><p>A little more than food.</p></div>
      <span className="bb-bites-edition">DAILY DISCOVERY</span>
    </div>
    <div className="bb-bites-preview" key={story.id} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <StoryPhoto story={story} key={story.id}/>
      <div className="bb-bites-preview-copy">
        <span className="bb-bites-kicker">{story.category}</span>
        <h3>{story.title}</h3>
        <button ref={trigger} type="button" className="bb-bites-open" onClick={()=>{setAnswer(null);setOpen(true);}}>{story.format==="quiz"?"Take a guess":"Reveal the secret"} <ArrowRight size={15} aria-hidden="true"/></button>
      </div>
    </div>
    <div className="bb-bites-nav">
      <button type="button" aria-label="Previous food story" onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
      <div className="bb-bites-progress">{BRO_BITES.map((s,i)=><button key={s.id} type="button" aria-label={"Food story "+(i+1)} aria-current={index===i?"true":undefined} onClick={()=>select(i)}><span/></button>)}</div>
      <span className="bb-bites-count">{index+1}/{BRO_BITES.length}</span>
      <button type="button" aria-label="Next food story" onClick={()=>move(1)}><ChevronRight size={18}/></button>
    </div>
    <dialog ref={dialog} className="bb-bites-reader" aria-labelledby={headingId} onCancel={e=>{e.preventDefault();close();}} onClose={()=>{setOpen(false);trigger.current?.focus();}} onClick={e=>{if(e.target===dialog.current)close();}}>
      {open && <div className="bb-bites-reader-inner" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="bb-bites-reader-top"><span>bro<span className="bb-bites-red">bites.</span></span><button type="button" aria-label="Save food story" aria-pressed={saved.includes(story.id)} onClick={toggleSave}><Heart size={21} fill={saved.includes(story.id)?"#ff2438":"none"}/></button><button type="button" aria-label="Close food discovery" onClick={close}><X size={23}/></button></div>
        <div className="bb-bites-reader-story" key={story.id}>
          <StoryPhoto story={story} key={story.id}/>
          <div className="bb-bites-reader-copy">
            <p className="bb-bites-kicker">{story.category} · {index+1} of {BRO_BITES.length}</p>
            <h2 id={headingId}>{story.title}</h2>
            {!revealed ? <>
              <p>{story.teaser}</p>
              {story.options.map((option,i)=><button key={option} className="bb-bites-option" type="button" onClick={()=>setAnswer(i)}>{option}<span aria-hidden="true">○</span></button>)}
              <button type="button" className="bb-bites-reveal" onClick={()=>setAnswer("reveal")}>Reveal the answer <ArrowRight size={16}/></button>
            </> : <div className="bb-bites-answer" role="status">
              <strong>{answer===story.correct?<Check size={20}/>:<Lightbulb size={20}/>} {answer===story.correct?"You got it!":"Here's the secret."}</strong>
              <p>{story.explanation}</p>
              <a href={story.source} target="_blank" rel="noreferrer">Source: {story.sourceLabel}</a>
            </div>}
          </div>
        </div>
        <div className="bb-bites-reader-bottom"><button type="button" onClick={()=>move(-1)} aria-label="Previous story in reader"><ChevronLeft size={19}/> Previous</button><button type="button" onClick={()=>move(1)} aria-label="Next story in reader">Next discovery <ArrowRight size={19}/></button></div>
      </div>}
    </dialog>
  </section>;
}
