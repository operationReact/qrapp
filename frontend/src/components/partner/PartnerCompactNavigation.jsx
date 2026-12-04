import { useState } from "react";
import { ChevronDown } from "lucide-react";
export function SectionTabs({options,value,onChange,label="Choose section"}){
 return <nav className="bb-section-tabs" aria-label={label}>{options.map(([key,name])=><button type="button" key={key} aria-pressed={key===value} onClick={()=>onChange(key)}>{name}</button>)}</nav>;
}
export function Disclosure({title,children,initial=false}){
 const [open,setOpen]=useState(initial);
 return <section className="bb-disclosure"><button className="bb-disclosure-trigger" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><strong>{title}</strong><ChevronDown size={16} className={open?"is-open":""}/></button>{open&&<div className="bb-disclosure-content">{children}</div>}</section>;
}
