import React, { useEffect, useRef, useState } from "react";
import { ImageIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function AddMemoryFlow({ open, onOpenChange, onCreated, locations, activeLocationId, canGlobal }) {
  const [file,setFile]=useState(null), [preview,setPreview]=useState(null);
  const [caption,setCaption]=useState(""), [eventLabel,setEventLabel]=useState(""), [description,setDescription]=useState("");
  const [global,setGlobal]=useState(false), [locationId,setLocationId]=useState("");
  const [confirmed,setConfirmed]=useState(false), [busy,setBusy]=useState(false), [error,setError]=useState("");
  const input=useRef(null), submitting=useRef(false);
  useEffect(()=>{ if(open){setFile(null);setCaption("");setEventLabel("");setDescription("");setGlobal(false);setLocationId(activeLocationId?String(activeLocationId):"");setConfirmed(false);setError("");} },[open,activeLocationId]);
  useEffect(()=>{if(!file){setPreview(null);return;} const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url);},[file]);
  const choose=(e)=>{const selected=e.target.files?.[0];e.target.value="";if(!selected)return;
    if(!["image/jpeg","image/png","image/webp"].includes(selected.type)||selected.size>5*1024*1024){setError("Choose a JPEG, PNG or WEBP photo up to 5 MB.");return;}
    setFile(selected);setConfirmed(false);setError("");
  };
  const valid=Boolean(file&&caption.trim()&&(global||locationId)&&confirmed);
  const submit=async(publish)=>{
    if(!valid||submitting.current)return;submitting.current=true;setBusy(true);setError("");
    try{await onCreated({file,caption:caption.trim(),eventLabel,description,locationId:global?null:locationId,global,publish,permissionConfirmed:confirmed});}
    catch{setError("Could not save the memory. Check the details and retry.");}
    finally{submitting.current=false;setBusy(false);}
  };
  return <Dialog open={open} onOpenChange={(next)=>{if(!busy)onOpenChange(next);}}>
    <DialogContent showCloseButton={!busy} className="hoh-add-dialog">
      <DialogHeader className="hoh-add-header"><DialogTitle>Add memory</DialogTitle><DialogDescription>Share a celebration or save it for later.</DialogDescription></DialogHeader>
      <div className="hoh-add-body">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choose} />
        <button type="button" disabled={busy} className="hoh-photo-choice" onClick={()=>input.current?.click()}>
          {preview?<img src={preview} alt="Full photo preview"/>:<span className="flex flex-col items-center gap-2"><ImageIcon size={28}/>Choose photo<small>JPEG, PNG, WEBP · up to 5 MB</small></span>}
        </button>
        {file&&<div className="flex items-center justify-between gap-2 text-xs"><span className="truncate">{file.name}</span><button type="button" className="shrink-0 font-semibold text-[#e51d35]" disabled={busy} onClick={()=>input.current?.click()}>Change photo</button></div>}
        <label className="hoh-field">Caption *<Input disabled={busy} value={caption} maxLength={240} onChange={e=>setCaption(e.target.value)} placeholder="A happy moment"/></label>
        <label className="hoh-field">Event / client name<Input disabled={busy} value={eventLabel} maxLength={160} onChange={e=>setEventLabel(e.target.value)} placeholder="Optional"/></label>
        <label className="hoh-field">Description<textarea disabled={busy} value={description} maxLength={500} onChange={e=>setDescription(e.target.value)} rows={2} placeholder="Optional" /></label>
        <label className="hoh-field">Location<select disabled={global||busy} value={locationId} onChange={e=>{setLocationId(e.target.value);setConfirmed(false);}}><option value="">Select location</option>{locations.map(loc=><option key={loc.id} value={loc.id}>{loc.name||loc.title}</option>)}</select></label>
        {canGlobal&&<label className="hoh-check"><input disabled={busy} type="checkbox" checked={global} onChange={e=>{setGlobal(e.target.checked);setConfirmed(false);}}/>Global memory (all locations)</label>}
        <label className="hoh-check"><input disabled={busy} type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have permission to share this photo in the customer gallery, including permission from a parent or guardian for any children shown.</label>
        {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
      <DialogFooter className="hoh-add-footer">
        <Button variant="outline" disabled={!valid||busy} onClick={()=>submit(false)}>Save as approved</Button>
        <Button disabled={!valid||busy} onClick={()=>submit(true)} className="hoh-primary">{busy?"Saving…":"Publish memory"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
