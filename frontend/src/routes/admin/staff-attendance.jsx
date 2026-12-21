import {createFileRoute} from "@tanstack/react-router";
import {useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {RoleGuard} from "@/components/RoleGuard";
import {ROLE,hasRole} from "@/lib/roles";
import {useLocation} from "@/context/LocationContext";
import {useAuth} from "@/context/AuthContext";
import {apiClient} from "@/services";
import {Dialog,DialogContent,DialogTitle,DialogClose} from "@/components/ui/dialog";
import {CalendarDays,ChevronLeft,ChevronRight,UserRound,Search,X,ClipboardCheck} from "lucide-react";
import {toast} from "sonner";
import "@/styles/admin-team.css";

export const Route=createFileRoute("/admin/staff-attendance")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><AttendancePage/></RoleGuard>});
const endpoint="/api/admin/location-staff";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const statuses={UNMARKED:"Not marked",PRESENT:"Present",HALF_DAY:"Half day",ABSENT:"Absent",PAID_LEAVE:"Paid leave",UNPAID_LEAVE:"Unpaid leave",WEEKLY_OFF:"Weekly off"};
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(n));
const dateLabel=d=>new Intl.DateTimeFormat("en-IN",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(new Date(d+"T00:00:00Z"));
const shiftDay=(d,n)=>{const x=new Date(d+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
function AttendancePage(){
 const {activeLocationId,isLoading}=useLocation();const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food court…</p>;
 if(activeLocationId==null)return <p className="p-4">Select a food court.</p>;
 if(!hasRole(user,[ROLE.ADMIN,ROLE.SUPER_ADMIN],activeLocationId))return <p role="alert" className="p-4">Access denied for this food court.</p>;
 return <AttendanceWorkspace key={String(activeLocationId)} locationId={activeLocationId} userId={user?.id??user?.info?.id}/>;
}
function AttendanceWorkspace({locationId,userId}){
 const qc=useQueryClient(),key=["location-staff",userId,locationId];
 const [date,setDate]=useState(today),[view,setView]=useState("daily"),[search,setSearch]=useState(""),[filter,setFilter]=useState("ALL"),[form,setForm]=useState(null);
 const month=date.slice(0,7),from=month+"-01",to=month+"-"+new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
 const staff=useQuery({queryKey:key,queryFn:async()=> (await apiClient.get(endpoint,{params:{locationId}})).data});
 const roster=useQuery({queryKey:[...key,"workdays",month],queryFn:async()=> (await apiClient.get(endpoint+"/workdays",{params:{locationId,from,to}})).data});
 const save=useMutation({mutationFn:()=>apiClient.put(endpoint+"/"+form.userId+"/workday",{date:form.date,shiftStart:form.shiftStart||null,shiftEnd:form.shiftEnd||null,status:form.status,dailyRate:form.dailyRate===""?null:form.dailyRate,note:form.note},{params:{locationId}}),onSuccess:async()=>{await qc.invalidateQueries({queryKey:key});setForm(null);toast.success("Workday saved");}});
 const people=Array.isArray(staff.data)?staff.data:[], rows=roster.data?.workdays||[];
 const daily=people.filter(s=>s.active||rows.some(r=>String(r.userId)===String(s.id)&&r.workDate===date)).map(s=>({staff:s,record:rows.find(r=>String(r.userId)===String(s.id)&&r.workDate===date)}));
 const matches=s=>[s.name,s.phone].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase()));
 const visible=daily.filter(({staff:s,record:r})=>matches(s)&&(filter==="ALL"||(r?.status||"UNMARKED")===filter));
 const history=rows.filter(r=>{const person=people.find(s=>String(s.id)===String(r.userId));return (!search||matches(person||{}))&&(filter==="ALL"||r.status===filter)});
 const edit=(s,r)=>{setForm({userId:String(s.id),name:s.name,date:r?.workDate||date,shiftStart:r?.shiftStart?.slice(0,5)||"",shiftEnd:r?.shiftEnd?.slice(0,5)||"",status:r?.status||"UNMARKED",dailyRate:r?.dailyRate==null?"":String(r.dailyRate),note:r?.note||""});save.reset()};
 const set=(k,v)=>setForm(f=>({...f,[k]:v}));
 const valid=form&&form.userId&&form.date&&(!form.shiftStart&&!form.shiftEnd||form.shiftStart&&form.shiftEnd&&form.shiftEnd>form.shiftStart)&&(!(form.date>today())||form.status==="UNMARKED");
 const isLoading=staff.isPending||roster.isPending, isError=staff.isError||roster.isError;
 const present=daily.filter(x=>["PRESENT","HALF_DAY"].includes(x.record?.status)).length;
 const unmarked=daily.filter(x=>!x.record||x.record.status==="UNMARKED").length;
 const close=()=>{if(!save.isPending){setForm(null);save.reset()}};
 const row=(s,r,key)=> <article className="bb-team-attendance" key={key}><div className="bb-team-avatar"><UserRound size={19}/></div><div className="bb-team-person-copy"><strong>{s.name}</strong><small>{view==="history"?dateLabel(r.workDate):s.role==="MANAGER"?"Manager":"Kitchen staff"}{r?.shiftStart?" · "+r.shiftStart.slice(0,5)+"–"+r.shiftEnd.slice(0,5):""}</small>{r?.note&&<small>{r.note}</small>}</div><div className="bb-team-attendance-end"><span className="bb-team-status" data-status={r?.status||"UNMARKED"}>{statuses[r?.status||"UNMARKED"]}</span><button className="bb-team-small" onClick={()=>edit(s,r)}>{r?"Edit":"Mark"}</button>{view==="history"&&<small>{r.estimatedPay==null?"Review":money(r.estimatedPay)}</small>}</div></article>;
 return <main className="bb-team" data-testid="staff-attendance-workspace">
  <div className="bb-team-tabs" role="tablist" aria-label="Attendance views">{[["daily","Daily attendance"],["history","Monthly review"]].map(([id,label])=><button key={id} role="tab" aria-selected={view===id} onClick={()=>{setView(id);setFilter("ALL")}}>{label}</button>)}</div>
  <div className="bb-team-datebar">{view==="daily"?<><button aria-label="Previous day" onClick={()=>setDate(shiftDay(date,-1))}><ChevronLeft size={19}/></button><label><CalendarDays size={16}/><input aria-label="Work date" type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/></label><button aria-label="Next day" onClick={()=>setDate(shiftDay(date,1))}><ChevronRight size={19}/></button><button onClick={()=>setDate(today())}>Today</button></>:<label><CalendarDays size={16}/><input aria-label="Reporting month" type="month" value={month} onChange={e=>{if(e.target.value)setDate(e.target.value+"-01")}}/></label>}</div>
  <div className="bb-team-stats">{(view==="daily"?[["Staff",daily.length],["Present / half",present],["Unmarked",unmarked]]:[["Workdays",rows.length],["Needs review",roster.data?.incompleteRecords??0],["Draft gross",money(roster.data?.estimatedGross??0)]]).map(([label,count])=><div key={label}><strong>{isLoading||isError?"—":count}</strong><span>{label}</span></div>)}</div>
  <div className="bb-team-search"><Search size={17}/><input aria-label="Search attendance" placeholder="Search staff" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button aria-label="Clear search" onClick={()=>setSearch("")}><X size={16}/></button>}</div>
  <div className="bb-team-scroll" aria-label="Attendance status filter">{[["ALL","All"],...Object.entries(statuses)].map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</div>
  {isError?<div role="alert" className="bb-team-empty">Unable to load staff or attendance. <button onClick={()=>{staff.refetch();roster.refetch()}}>Retry</button></div>:isLoading?<p role="status" className="bb-team-empty">Loading roster…</p>:<section className="bb-team-list" aria-label={view==="daily"?"Daily roster":"Attendance history"}>{view==="daily"?visible.length?visible.map(({staff:s,record:r})=>row(s,r,s.id)):<div className="bb-team-empty"><ClipboardCheck size={25}/><strong>{people.length?"No matching staff":"No staff added yet"}</strong><p>{people.length?"Try a different date or filter.":"Create staff accounts in Staff Management first."}</p></div>:history.length?history.map(r=>row(people.find(s=>String(s.id)===String(r.userId))||{id:r.userId,name:"Staff member"},r,r.id)):<div className="bb-team-empty">No workdays recorded for this filter.</div>}</section>}
  {view==="history"&&<details className="bb-team-info"><summary>How the draft estimate is calculated</summary><p>Present and paid leave use the recorded daily rate; half day uses half the rate. Absent and unpaid leave are zero. Weekly off and unmarked days require review. Missing days, salary rules, overtime, statutory deductions and actual payment are not included. No expense or money transfer is created.</p></details>}
  <Dialog open={!!form} onOpenChange={next=>{if(!next)close()}}><DialogContent className="bb-ap-dialog bb-team-dialog" showCloseButton={false}>
    <header className="bb-ap-heading"><div><DialogTitle>Record workday</DialogTitle><p>{form?.name} · {form&&dateLabel(form.date)}</p></div><DialogClose className="bb-ap-icon" aria-label="Close workday" disabled={save.isPending}><X size={20}/></DialogClose></header>
    {form&&<form className="bb-team-form" onSubmit={e=>{e.preventDefault();if(valid&&!save.isPending)save.mutate()}}>
      <fieldset><legend>Attendance</legend><div className="bb-team-status-options">{Object.entries(statuses).map(([id,label])=><button key={id} type="button" aria-pressed={form.status===id} disabled={form.date>today()&&id!=="UNMARKED"} onClick={()=>set("status",id)}>{label}</button>)}</div></fieldset>
      {form.date>today()&&<p className="bb-team-hint">Future shifts must remain unmarked.</p>}
      <div className="bb-team-fields"><label>Shift start (IST)<input type="time" value={form.shiftStart} onChange={e=>set("shiftStart",e.target.value)}/></label><label>Shift end (IST)<input type="time" value={form.shiftEnd} onChange={e=>set("shiftEnd",e.target.value)}/></label></div>
      <label>Agreed daily rate (₹)<input type="number" min="0" max="9999999999.99" step="0.01" value={form.dailyRate} onChange={e=>set("dailyRate",e.target.value)} placeholder="Optional"/></label>
      <label>Note<input maxLength={240} value={form.note} onChange={e=>set("note",e.target.value)} placeholder="Optional"/></label>
      <p className="bb-team-hint">Same-day shifts only. Updates are recorded in the audit history. Daily rate may be added later.</p>
      {save.isError&&<p role="alert" className="bb-team-error">Could not save workday. Check staff, dates and access.</p>}
      <button className="bb-team-primary" type="submit" disabled={!valid||save.isPending}>{save.isPending?"Saving…":"Save workday"}</button>
    </form>}
  </DialogContent></Dialog>
 </main>;
}
