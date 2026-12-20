import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPreOrderSchedule } from "@/services/order-service";
import { CalendarClock } from "lucide-react";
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
function slotLabel(time) {const [h,m]=time.split(":").map(Number);return `${h%12||12}:${String(m).padStart(2,"0")} ${h<12?"AM":"PM"}`}
export function usePreOrderSchedule(locationId, initial) {
  const [date,setDate]=useState(initial?.slice(0,10)||"");
  const [time,setTime]=useState(initial?.slice(11,16)||"");
  const query=useQuery({queryKey:["pre-orders","schedule",locationId,date],queryFn:()=>getPreOrderSchedule(locationId,date),enabled:!!locationId,staleTime:0,refetchInterval:15000});
  const schedule=query.data;
  const chosen=date||schedule?.date||"";
  const available=schedule?.slots?.filter(s=>s.remaining>0)||[];
  const valid=!query.isError&&schedule?.rules?.enabled&&schedule.date===chosen&&available.some(s=>s.time===time);
  useEffect(()=>{if(schedule&&!date)setDate(schedule.date)},[schedule,date]);
  useEffect(()=>{if(schedule?.date===chosen&&available.length&&!available.some(s=>s.time===time))setTime(available[0].time)},[schedule,chosen,time]);
  return {date:chosen,time,setDate,setTime,schedule,query,valid,scheduledAt:valid?`${chosen}T${time}:00`:""};
}
export default function PreOrderSchedulePicker({model}){
  const {date,time,setDate,setTime,schedule,query}=model;
  const days=schedule?.earliestDate?Array.from({length:6},(_,i)=>addDays(schedule.earliestDate,i)):[];
  return <section className="bb-booking-panel">
    <div className="bb-booking-title"><CalendarClock size={20}/><div><h2>Schedule pickup</h2><p>Choose a future date and collection time</p></div></div>
    {query.isError?<p role="alert" className="text-sm text-red-700">Could not load pickup availability. <Button variant="link" onClick={()=>query.refetch()}>Retry</Button></p>:<>
    <label className="bb-booking-date">Pickup date <input type="date" aria-label="Pickup date" min={schedule?.earliestDate||indiaDate(1)} value={date} onChange={e=>{setTime("");setDate(e.target.value)}}/></label>
    {!!days.length&&<div className="bb-booking-days">{days.map(day=><button key={day} type="button" aria-pressed={day===date} onClick={()=>{setTime("");setDate(day)}} disabled={!schedule.rules.weekends&&[0,6].includes(new Date(day+"T00:00:00Z").getUTCDay())}><small>{datePart(day,{weekday:"short"})}</small><strong>{datePart(day,{day:"numeric"})}</strong><small>{datePart(day,{month:"short"})}</small></button>)}</div>}
    <span className="bb-booking-label">Pickup time · IST</span>
    {query.isFetching&&!schedule?<p className="text-sm">Loading pickup times…</p>:schedule&&!schedule.rules.enabled?<p className="text-sm text-red-700">Pre-orders are temporarily paused.</p>:<div className="bb-booking-slots">{schedule?.slots?.map(slot=><button key={slot.time} type="button" aria-pressed={time===slot.time} disabled={!slot.remaining} onClick={()=>setTime(slot.time)}>{slotLabel(slot.time)}<small>{slot.remaining?slot.remaining+" left":"Unavailable"}</small></button>)}</div>}
    {schedule&&<p className="bb-booking-hint">Book at least {schedule.rules.leadDays} day(s) in advance · Next eligible date may change after {slotLabel(schedule.rules.cutoff)} IST.</p>}
    </>}
  </section>
}
