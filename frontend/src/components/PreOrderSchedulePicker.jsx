import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPreOrderSchedule } from "@/services/order-service";
import { CalendarClock, CalendarDays, Clock } from "lucide-react";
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

export function usePreOrderSchedule(locationId, initial) {
  const [date,setDate]=useState(initial?.slice(0,10)||"");
  const [time,setTime]=useState(initial?.slice(11,16)||"");
  const query=useQuery({queryKey:["pre-orders","schedule",locationId,date],queryFn:()=>getPreOrderSchedule(locationId,date),enabled:!!locationId,staleTime:0,refetchInterval:15000});
  const schedule=query.data;
  const chosen=date||schedule?.date||"";
  const available=schedule?.slots?.filter(s=>s.remaining>0)||[];
  const valid=!query.isError&&schedule?.rules?.enabled&&schedule.date===chosen&&available.some(s=>s.time===time);
  useEffect(()=>{if(schedule&&!date)setDate(schedule.date)},[schedule,date]);
  // Drop a time that is no longer bookable on this date; never pick one for the customer.
  useEffect(()=>{if(time&&schedule?.date===chosen&&!available.some(s=>s.time===time))setTime("")},[schedule,chosen,time]);
  const slot=schedule?.slots?.find(s=>s.time===time);
  const period=slot?.period?schedule?.periods?.find(p=>p.id===slot.period)||null:null;
  return {date:chosen,time,setDate,setTime,schedule,query,valid,period,periodId:period?.id||"",scheduledAt:valid?`${chosen}T${time}:00`:""};
}

export default function PreOrderSchedulePicker({model,onTimeChange}){
  const {date,time,setDate,setTime,schedule,query}=model;
  const [showCalendar,setShowCalendar]=useState(false);
  const days=schedule?.earliestDate?Array.from({length:7},(_,i)=>addDays(schedule.earliestDate,i)):[];
  const outside=date&&days.length&&!days.includes(date);
  const chips=outside?[...days,date]:days;
  const pickDate=day=>{setTime("");setDate(day);};
  const pickTime=slot=>{setTime(slot.time);onTimeChange?.(slot);};
  const groups=groupSlots(schedule);
  const lead=schedule?.rules?.leadDays;
  return <section className="bb-booking-panel">
    <div className="bb-booking-title"><CalendarClock size={20}/><div><h2>Schedule pickup</h2><p>Choose a date, then a pickup time</p></div></div>
    {query.isError?<p role="alert" className="text-sm text-red-700">Could not load pickup availability. <Button variant="link" onClick={()=>query.refetch()}>Retry</Button></p>:<>
    <div className="bb-booking-row"><span className="bb-booking-label">Pickup date</span>
      {schedule&&<span className="bb-booking-note">Order by {slotLabel(schedule.rules.cutoff)}, {lead>1?`${lead} days before`:"the day before"}</span>}</div>
    {!!chips.length&&<div className="bb-booking-days" role="group" aria-label="Pickup date">
      {chips.map(day=><button key={day} type="button" aria-pressed={day===date} onClick={()=>pickDate(day)} disabled={!schedule.rules.weekends&&isWeekend(day)}>
        <small>{datePart(day,{weekday:"short"})}</small><strong>{datePart(day,{day:"numeric"})}</strong><small>{datePart(day,{month:"short"})}</small></button>)}
      <button type="button" className="bb-booking-other" aria-expanded={showCalendar} onClick={()=>setShowCalendar(v=>!v)}><CalendarDays size={18} aria-hidden="true"/><small>Other date</small></button>
    </div>}
    {(showCalendar||!chips.length)&&<label className="bb-booking-date">Choose a later date
      <input type="date" min={schedule?.earliestDate||indiaDate(1)} value={date} onChange={e=>{if(e.target.value){pickDate(e.target.value);setShowCalendar(false);}}}/></label>}

    <span className="bb-booking-label">Pickup time · IST</span>
    {query.isFetching&&!schedule?<p className="text-sm">Loading pickup times…</p>:schedule&&!schedule.rules.enabled?<p className="text-sm text-red-700">Pre-orders are temporarily paused.</p>:
      !groups.some(g=>g.slots.some(s=>s.remaining>0))?<p className="text-sm text-zinc-600">No pickup times left on this date. Please choose another date.</p>:
      groups.map(g=><div key={g.id||"all"} className="bb-booking-period">
        <span className="bb-booking-period-name">{g.name}</span>
        <div className="bb-booking-slots">{g.slots.map(slot=><button key={slot.time} type="button" aria-pressed={time===slot.time} disabled={!slot.remaining} onClick={()=>pickTime(slot)}>
          {slotLabel(slot.time)}{!slot.remaining&&<small>Full</small>}</button>)}</div>
      </div>)}
    {schedule&&<p className="bb-booking-hint"><Clock size={14} aria-hidden="true"/>{model.valid?<>Pickup: <strong>{pickupLabel(model.scheduledAt)}</strong></>:"Pick a time to see the dishes served then."}</p>}
    </>}
  </section>
}
