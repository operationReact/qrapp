import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPreOrderSchedule } from "@/services/order-service";
import { Clock, ChevronDown, Sun, Utensils, Moon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import "@/styles/pre-order-experience.css";

export function indiaDate(offset = 0, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const get = k => Number(parts.find(p=>p.type===k).value);
  return new Date(Date.UTC(get("year"),get("month")-1,get("day")+offset)).toISOString().slice(0,10);
}
export function pickupLabel(value) {
  if (!value) return "";
  // The API stores India-local business timestamps, not UTC instants.
  const date = new Date(value.slice(0,16)+":00+05:30");
  return new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(date);
}
function addDays(day,n) { const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10); }
function datePart(day,options) {return new Intl.DateTimeFormat("en-IN",{...options,timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"))}
export function slotLabel(time) {const [h,m]=time.split(":").map(Number);return `${h%12||12}:${String(m).padStart(2,"0")} ${h<12?"AM":"PM"}`}
const slotAvailable = slot => slot.available ?? slot.remaining > 0;
const isWeekend = day => [0,6].includes(new Date(day+"T00:00:00Z").getUTCDay());

/** Groups the API's slots under its meal periods, in period order. */
export function groupSlots(schedule) {
  const slots = schedule?.slots || [];
  const periods = schedule?.periods?.length ? schedule.periods : [{ id: "", name: "Pickup times" }];
  const groups = periods.map(p => ({ ...p, slots: slots.filter(s => (s.period || "") === p.id || (!p.id && !s.period)) }));
  const known = new Set(periods.map(p => p.id));
  const rest = slots.filter(s => s.period && !known.has(s.period));
  if (rest.length) groups.push({ id: "other", name: "Other times", slots: rest });
  return groups.filter(g => g.slots.length);
}

export function usePreOrderSchedule(locationId, initial, autoSelect = false) {
  const [date,setDate]=useState(initial?.slice(0,10)||"");
  const [time,setTime]=useState(initial?.slice(11,16)||"");
  const [selectedPeriod,setSelectedPeriod]=useState("");
  const query=useQuery({queryKey:["pre-orders","schedule",locationId,date],queryFn:()=>getPreOrderSchedule(locationId,date),enabled:!!locationId,staleTime:0,refetchInterval:15000});
  const schedule=query.data;
  const chosen=date||schedule?.date||"";
  const maximum=schedule?.maxDate||indiaDate(7);
  const available=(schedule?.slots||[]).filter(slotAvailable);
  const slot=available.find(s=>s.time===time);
  const periodId=selectedPeriod||slot?.period||schedule?.periods?.[0]?.id||"";
  const period=schedule?.periods?.find(p=>p.id===periodId)||null;
  const bookable=!!schedule&&chosen>=schedule.earliestDate&&chosen<=maximum&&!isWeekend(chosen);
  const valid=!query.isError&&bookable&&schedule.rules.enabled&&schedule.date===chosen&&slot?.period===periodId&&!!slot;
  useEffect(()=>{
    if(!schedule)return;
    if(!date||date<schedule.earliestDate||date>maximum||isWeekend(date)){
      const next=schedule.earliestDate<=maximum?schedule.earliestDate:maximum;
      if(next!==date){setDate(next);setTime("");}
    }
  },[schedule,date,maximum]);
  useEffect(()=>{
    if(!schedule||schedule.date!==chosen)return;
    if(!slot||slot.period!==periodId){
      const next=autoSelect&&bookable?available.find(s=>s.period===periodId)?.time||"":"";
      if(next!==time)setTime(next);
    }
  },[schedule,chosen,time,periodId,slot,autoSelect,bookable,available]);
  const selectPeriod=id=>{setSelectedPeriod(id);setTime(autoSelect?available.find(s=>s.period===id)?.time||"":"")};
  const selectDate=day=>{setSelectedPeriod(periodId);setDate(day);setTime("")};
  return {date:chosen,time,setDate:selectDate,setTime,schedule,query,valid,period,periodId,selectPeriod,scheduledAt:valid?`${chosen}T${time}:00`:""};
}

const ICONS={breakfast:Sun,lunch:Utensils,dinner:Moon};
export default function PreOrderSchedulePicker({model,onTimeChange,onPeriodChange,mealCounts}){
  const {date,time,setDate,setTime,schedule,query,periodId,selectPeriod}=model;
  const [showTimes,setShowTimes]=useState(false);
  const [pendingTime,setPendingTime]=useState("");
  const max=schedule?.maxDate||indiaDate(7);
  const days=Array.from({length:7},(_,i)=>addDays(max,i-6));
  const groups=groupSlots(schedule);
  const slots=groups.find(g=>g.id===periodId)?.slots||[];
  const choosePeriod=p=>{selectPeriod(p.id);onPeriodChange?.(p.id);setShowTimes(false)};
  const chooseTime=slot=>{if(mealCounts){setPendingTime(slot.time);return;}setTime(slot.time);onTimeChange?.(slot);setShowTimes(false)};
  const applyTime=()=>{const slot=slots.find(s=>s.time===pendingTime&&slotAvailable(s));if(slot){setTime(slot.time);onTimeChange?.(slot);setShowTimes(false);}};
  return <section className="bb-compact-schedule">
    <div className="bb-compact-date-head"><strong>Pickup date</strong><small>{datePart(days[0],{month:"short",day:"numeric"})} – {datePart(days[6],{month:"short",day:"numeric"})}</small></div>
    <div className="bb-compact-days" role="group" aria-label="Pickup date">
      {days.map(day=>{const closed=isWeekend(day),cutoff=!closed&&!!schedule&&day<schedule.earliestDate;
        return <button key={day} type="button" aria-pressed={date===day} aria-label={datePart(day,{weekday:"long",day:"numeric",month:"long"})+(closed?", Closed":cutoff?", Cutoff":"")} disabled={!schedule||!schedule.rules.enabled||closed||cutoff} onClick={()=>setDate(day)}>
          <small>{datePart(day,{weekday:"short"})}</small><strong>{datePart(day,{day:"numeric"})}</strong><small>{closed?"Closed":cutoff?"Cutoff":datePart(day,{month:"short"})}</small></button>})}
    </div>
    <p className="bb-compact-rule"><Clock size={12}/> Weekdays only · {schedule?`Order by ${slotLabel(schedule.rules.cutoff)}, ${schedule.rules.leadDays===1?"day before":schedule.rules.leadDays+" days before"}`:"Up to 7 days ahead"}</p>
    {query.isError?<p role="alert">Could not load pickup availability. <Button variant="link" onClick={()=>query.refetch()}>Retry</Button></p>:schedule&&!schedule.rules.enabled?<p role="status">Pre-orders are temporarily paused.</p>:<>
      <div className="bb-compact-meals" role="tablist" aria-label="Meal categories">
        {(schedule?.periods||[]).map(p=>{const Icon=ICONS[p.id];return <button key={p.id} type="button" role="tab" aria-selected={periodId===p.id} onClick={()=>choosePeriod(p)}>{Icon&&<Icon size={14}/>} {p.name}{mealCounts&&<small>{mealCounts[p.id]??0}</small>}</button>})}
      </div>
      <div className="bb-compact-time"><span><Clock size={15}/> Pickup time <small>· IST</small></span><button type="button" aria-expanded={showTimes} disabled={!slots.length} onClick={()=>{setPendingTime(time);setShowTimes(v=>!v)}}>{model.valid?slotLabel(time):"Select time"} <ChevronDown size={15}/></button></div>
      {showTimes&&<>{mealCounts&&<button type="button" className="bb-compact-slot-backdrop" aria-label="Dismiss pickup times" onClick={()=>setShowTimes(false)}/>}<div className={mealCounts?"bb-compact-slots bb-compact-slot-sheet":"bb-compact-slots"} role="group" aria-label="Pickup slots"><div><strong>Pickup time</strong><button type="button" aria-label="Close pickup slots" onClick={()=>setShowTimes(false)}><X size={16}/></button></div><div className="bb-compact-slot-grid">{slots.map(s=><button type="button" key={s.time} aria-pressed={s.time===(mealCounts?pendingTime:time)} disabled={!slotAvailable(s)} onClick={()=>chooseTime(s)}>{slotLabel(s.time)}</button>)}</div>{mealCounts&&<button type="button" className="bb-compact-slot-done" disabled={!slots.some(s=>s.time===pendingTime&&slotAvailable(s))} onClick={applyTime}>Done</button>}</div></>}
      {schedule&&schedule.date===date&&!slots.some(slotAvailable)&&<p className="bb-compact-empty">No available slots for this meal. Choose another date or meal.</p>}
    </>}
  </section>
}
