import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { RoleGuard } from "@/components/RoleGuard";
import { ROLE } from "@/lib/roles";
import { apiClient } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DownloadSimpleIcon, FileXlsIcon } from "@phosphor-icons/react";

export const Route=createFileRoute("/admin/gst-sales")({component:()=> <RoleGuard roles={[ROLE.SUPER_ADMIN]}><GstSalesPage/></RoleGuard>});
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function GstSalesPage(){
 const [from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[to,setTo]=useState(today);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(false);
 const lastMonth=()=>{
   const [year,month]=today().split("-").map(Number);
   const first=new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,10);
   const last=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
   setFrom(first);setTo(last);
 };
 const days=(Date.parse(to)-Date.parse(from))/86400000;
 const valid=from&&to&&days>=0&&days<=92;
 async function download(e){
   e.preventDefault();if(!valid||busy)return;
   setBusy(true);setMessage("");setError(false);
   try{
     const result=await apiClient.get("/api/admin/gst-sales/export",{params:{from,to},responseType:"blob",timeout:120000});
     const url=URL.createObjectURL(result.data);
     try{const link=document.createElement("a");link.href=url;link.download="BroBro-GST-"+from+"-"+to+".xlsx";document.body.appendChild(link);link.click();link.remove();}
     finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
     setMessage("Workbook generated. Review the reconciliation notes before filing.");
   }catch(ex){
     setError(true);
     let detail="Unable to download report. Try a shorter date range.";
     try{const data=ex.response?.data;if(data instanceof Blob){const parsed=JSON.parse(await data.text());detail=parsed.message||parsed.detail||detail;}}catch{/* use safe fallback */}
     setMessage(detail);
   }finally{setBusy(false);}
 }
 return <main className="mx-auto w-full max-w-4xl space-y-4 p-3 sm:p-6">
  <header className="flex items-center gap-3"><div className="grid size-12 place-items-center rounded-xl bg-red-50 text-red-800"><FileXlsIcon size={26}/></div><div><h1 className="text-lg font-semibold sm:text-xl">GST Filing Centre</h1><p className="text-xs text-stone-500">Prepare monthly GST returns and reconcile actual sales.</p></div></header>
  <section className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Export period</h2><div className="flex gap-2"><Button variant="outline" size="sm" onClick={lastMonth}>Last month</Button><Button variant="outline" size="sm" onClick={()=>{setFrom(today().slice(0,7)+"-01");setTo(today());}}>This month</Button></div></div>
    <form className="space-y-3" onSubmit={download}><div className="grid gap-3 sm:grid-cols-2"><label className="min-w-0 text-sm">From<Input className="w-full" type="date" value={from} onChange={e=>setFrom(e.target.value)} required/></label><label className="min-w-0 text-sm">To<Input className="w-full" type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} required/></label></div>
    <p className="text-xs text-stone-500">All food courts and recorded GST registrations. Up to 93 days per export.</p>
    {!valid&&<p className="text-sm text-red-700">Choose a valid period of up to 93 days.</p>}
    <Button type="submit" disabled={!valid||busy} className="w-full sm:w-auto"><DownloadSimpleIcon size={18}/>{busy?"Generating workbook…":"Download Excel workbook"}</Button></form>
    {message&&<p role={error?"alert":"status"} className={"text-sm "+(error?"text-red-700":"text-green-700")}>{message}</p>}
  </section>
  <section className="rounded-xl border bg-white p-4 sm:p-5"><h2 className="font-semibold">What's included</h2><div className="mt-2 divide-y">{["GSTIN-wise GSTR-3B preparation","GSTR-1 HSN/SAC and rate-wise preparation","Invoice totals and tax breakup","Invoice register and item-level HSN/SAC tax snapshots","All order records and payment status","Manual invoices and manual item taxes","Refund and cancellation review","Filing and reconciliation notes"].map(label=><div key={label} className="flex items-center gap-2 py-2.5 text-sm"><FileXlsIcon size={16} className="shrink-0 text-stone-500"/>{label}</div>)}</div><p className="mt-3 rounded-lg bg-stone-50 p-3 text-xs text-stone-600">Use the GSTIN-wise preparation sheets with the official GST Returns Offline Tool. This is a reconciliation workbook, not a validated portal-import file or filed return. Review linked invoices, credit notes, incomplete historical snapshots and the appropriate GST return classification. Other taxable revenue and expenses are outside this export.</p><a className="mt-3 inline-block text-sm font-medium underline" href="https://www.gst.gov.in/download/returns" target="_blank" rel="noopener noreferrer">Official GST Returns Offline Tool</a></section>
 </main>;
}
