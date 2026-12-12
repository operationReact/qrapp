import {createFileRoute} from "@tanstack/react-router";
import {useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {RoleGuard} from "@/components/RoleGuard";
import {ROLE,hasRole} from "@/lib/roles";
import {useLocation} from "@/context/LocationContext";
import {useAuth} from "@/context/AuthContext";
import {apiClient} from "@/services";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

export const Route=createFileRoute("/admin/staff-attendance")({component:()=> <RoleGuard roles={[ROLE.ADMIN,ROLE.SUPER_ADMIN]}><AttendancePage/></RoleGuard>});
const endpoint="/api/admin/location-staff";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const statuses={UNMARKED:"Not marked",PRESENT:"Present",HALF_DAY:"Half day",ABSENT:"Absent",PAID_LEAVE:"Paid leave",UNPAID_LEAVE:"Unpaid leave",WEEKLY_OFF:"Weekly off"};
const initial=()=>({userId:"",date:today(),shiftStart:"",shiftEnd:"",status:"UNMARKED",dailyRate:"",note:""});
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(n));
function AttendancePage(){
 const {activeLocationId,activeLocation,isLoading}=useLocation();const {user}=useAuth();
 if(isLoading)return <p role="status" className="p-4">Loading food court…</p>;
 if(activeLocationId==null)return <p className="p-4">Select a food court.</p>;
 if(!hasRole(user,[ROLE.ADMIN,ROLE.SUPER_ADMIN],activeLocationId))return <p role="alert" className="p-4">Access denied for this food court.</p>;
 return <AttendanceWorkspace key={String(activeLocationId)} locationId={activeLocationId} name={activeLocation?.name} userId={user?.id??user?.info?.id}/>;
}
function AttendanceWorkspace({locationId,name,userId}){
 const qc=useQueryClient();const key=["location-staff",userId,locationId];
 const [month,setMonth]=useState(()=>today().slice(0,7)),[form,setForm]=useState(initial),[open,setOpen]=useState(false);
 const from=month+"-01",to=month+"-"+new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
 const staff=useQuery({queryKey:key,queryFn:async()=> (await apiClient.get(endpoint,{params:{locationId}})).data});
 const roster=useQuery({queryKey:[...key,"workdays",month],queryFn:async()=> (await apiClient.get(endpoint+"/workdays",{params:{locationId,from,to}})).data});
 const save=useMutation({mutationFn:()=>apiClient.put(endpoint+"/"+form.userId+"/workday",{date:form.date,shiftStart:form.shiftStart||null,shiftEnd:form.shiftEnd||null,status:form.status,dailyRate:form.dailyRate===""?null:form.dailyRate,note:form.note},{params:{locationId}}),onSuccess:()=>{setMonth(form.date.slice(0,7));setOpen(false);setForm(initial());qc.invalidateQueries({queryKey:key});}});
 const field="flex min-w-0 flex-col gap-1 text-xs font-medium text-stone-700";
 const valid=form.userId&&form.date&&(!form.shiftStart&&!form.shiftEnd||form.shiftStart&&form.shiftEnd&&form.shiftEnd>form.shiftStart)&&(!(form.date>today())||form.status==="UNMARKED");
 const rows=roster.data?.workdays||[];
 const edit=r=>{setForm({userId:String(r.userId),date:r.workDate,shiftStart:r.shiftStart?.slice(0,5)||"",shiftEnd:r.shiftEnd?.slice(0,5)||"",status:r.status,dailyRate:r.dailyRate==null?"":String(r.dailyRate),note:r.note||""});setOpen(true);save.reset();};
 return <main className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6" data-testid="staff-attendance-workspace">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold">Attendance &amp; payroll review</h1><p className="text-sm text-stone-500">{name} · Daily roster</p></div><Button onClick={()=>{setOpen(v=>!v);setForm(initial());save.reset();}}>{open?"Close":"Add workday"}</Button></header>
 <label className={field}>Reporting month<Input type="month" required value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value);}}/></label>
 {open&&<form className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();if(valid)save.mutate();}}>
 <label className={field}>Staff member<select className="h-10 rounded-md border bg-white px-2" required value={form.userId} onChange={e=>setForm({...form,userId:e.target.value})}><option value="">Select staff</option>{(staff.data||[]).filter(s=>s.active||String(s.id)===form.userId).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
 <label className={field}>Work date<Input required type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
 <label className={field}>Shift start (IST)<Input type="time" value={form.shiftStart} onChange={e=>setForm({...form,shiftStart:e.target.value})}/></label>
 <label className={field}>Shift end (IST)<Input type="time" value={form.shiftEnd} onChange={e=>setForm({...form,shiftEnd:e.target.value})}/></label>
 <label className={field}>Attendance<select className="h-10 rounded-md border bg-white px-2" value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{Object.entries(statuses).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
 <label className={field}>Agreed daily rate (₹)<Input type="number" min="0" max="9999999999.99" step="0.01" value={form.dailyRate} onChange={e=>setForm({...form,dailyRate:e.target.value})}/></label>
 <label className={field+" sm:col-span-2"}>Note<Input maxLength={240} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>
 <p className="text-xs text-stone-500 sm:col-span-2">Future shifts must remain unmarked. Only same-day shifts are supported. Daily rate is optional until payroll review. Saving the same staff member and date updates their existing workday with an audit record.</p>
 <Button type="submit" disabled={!valid||save.isPending}>{save.isPending?"Saving…":"Save workday"}</Button>
 {save.isError&&<p role="alert" className="text-sm text-red-700">Could not save workday. Check staff, dates and access.</p>}
 </form>}
 {staff.isError||roster.isError?<div role="alert" className="rounded-xl border bg-white p-4 text-sm text-red-700">Unable to load staff or attendance. <Button variant="outline" onClick={()=>{staff.refetch();roster.refetch();}}>Retry</Button></div>:staff.isPending||roster.isPending?<p role="status">Loading roster…</p>:<>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-3"><div className="rounded-xl border bg-white p-3"><p className="text-xs text-stone-500">Recorded workdays</p><strong className="text-xl">{rows.length}</strong></div><div className="rounded-xl border bg-white p-3"><p className="text-xs text-stone-500">Needs review</p><strong className="text-xl">{roster.data.incompleteRecords}</strong></div><div className="col-span-2 rounded-xl border bg-white p-3 sm:col-span-1"><p className="text-xs text-stone-500">Draft gross estimate</p><strong className="text-xl">{money(roster.data.estimatedGross)}</strong></div></div>
 <p className="text-xs text-stone-500">Present and paid leave use the recorded daily rate; half day uses half the rate. Absent and unpaid leave are zero in this draft. Weekly off and unmarked days require review. Missing days, salary rules, overtime, statutory deductions and actual payment are not included. This estimate does not create an expense or transfer money.</p>
 <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Roster &amp; attendance history</h2>{!rows.length?<p className="py-4 text-sm text-stone-500">No workdays recorded for this month.</p>:rows.map(r=><article className="flex flex-wrap items-center justify-between gap-2 border-b py-3 last:border-0" key={r.id}><div><p className="text-sm font-semibold">{staff.data.find(s=>s.id===r.userId)?.name||"Staff member"} · {r.workDate}</p><p className="text-xs text-stone-500">{statuses[r.status]}{r.shiftStart?" · "+r.shiftStart.slice(0,5)+"–"+r.shiftEnd.slice(0,5):""}</p>{r.note&&<p className="break-words text-xs text-stone-500">{r.note}</p>}</div><div className="flex items-center gap-2"><span className="text-sm font-medium">{r.estimatedPay==null?"Review":money(r.estimatedPay)}</span><Button size="sm" variant="outline" onClick={()=>edit(r)}>Edit</Button></div></article>)}</section>
 </>}
 </main>;
}
