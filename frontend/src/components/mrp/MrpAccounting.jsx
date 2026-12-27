import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { exportMrpAccounting, getMrpReconciliation, getMrpSetup, reconcileMrpStatement } from "@/services/mrp-product-service";
import { rupees } from "@/lib/expenseBills";
import { mrpGstError as error } from "@/lib/mrpGst";

const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const labels={MATCHED_REVIEW_REQUIRED:"Matches",AMOUNT_MISMATCH:"Amounts differ",AVAILABILITY_REVIEW:"Not claimable yet",NO_LOCAL_RECEIPT:"Bill not entered here",DUPLICATE_RECEIPT:"Entered twice",NOT_IN_UPLOAD:"Not in GSTR-2B"};
const cash=n=>n==null?"—":rupees(n);
const download=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const header="buyer_gstin,supplier_gstin,invoice_number,invoice_date,invoice_total,input_tax,availability\n";

export default function MrpAccounting({locationId}){
 const client=useQueryClient(),[from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[to,setTo]=useState(today);
 const [typed,setBuyer]=useState(null),[period,setPeriod]=useState(()=>today().slice(0,7)),[file,setFile]=useState(null),[filter,setFilter]=useState("ALL");
 const setup=useQuery({queryKey:["mrp-setup",locationId],queryFn:()=>getMrpSetup(locationId)}),company=setup.data?.companyGstin;
 const buyer=typed??company??"";
 const valid=/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(buyer)&&/^\d{4}-\d{2}$/.test(period);
 const key=["mrp-reconciliation",locationId,buyer,period];
 const q=useQuery({queryKey:key,queryFn:()=>getMrpReconciliation(locationId,buyer,period),enabled:valid});
 const reconcile=useMutation({mutationFn:({buyer,period,file})=>reconcileMrpStatement(locationId,buyer,period,file),onSuccess:(result,variables)=>{client.setQueryData(["mrp-reconciliation",locationId,variables.buyer,variables.period],result);setFilter("ALL")}});
 const report=useMutation({mutationFn:({kind,params})=>exportMrpAccounting(locationId,kind,params),onSuccess:(blob,v)=>download(blob,"mrp-"+v.kind+"-"+(v.params.period||v.params.from+"-"+v.params.to)+".csv")});
 const rows=q.data?.rows||[],visible=rows.filter(r=>filter==="ALL"||r.status===filter);
 const count=rows.filter(r=>r.status==="MATCHED_REVIEW_REQUIRED").length;
 return <><div><h2 className="kh-h">For your CA</h2><p className="kh-note">Files your CA can use for this location. They are not GST returns.</p></div>
 <div className="mrpe-card"><b>Bills and sales</b><div className="mrpe-fields"><label className="kh-field">From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="kh-field">To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
 <div className="mrpe-actions">{[["purchases","Purchase bills"],["sales","Sales and profit"]].map(([kind,label])=><button className="kh-btn" key={kind} disabled={!from||!to||from>to||report.isPending} onClick={()=>report.mutate({kind,params:{from,to}})}>{label}</button>)}</div><p className="kh-note">Up to 93 days at a time. A bill with several items has one row for each item. Sales are paid, completed and not refunded.</p></div>
 <div className="mrpe-card"><b>Check bills against GSTR-2B</b><p className="kh-note">GSTR-2B is the government's list of bills your suppliers reported. Ask your CA to put one month of it in this template, without credit notes.</p>
 <button className="kh-link" onClick={()=>download(new Blob([header],{type:"text/csv"}),"mrp-2b-template.csv")}>Download the template</button>
 <p className="kh-note">Dates as 2026-12-31. Availability is AVAILABLE, NOT_AVAILABLE or UNKNOWN. Amounts are the full bill with GST, and all its GST together.</p>
 <div className="mrpe-fields"><label className="kh-field is-wide">Our GST number<input value={buyer} maxLength={15} onChange={e=>{setBuyer(e.target.value.toUpperCase());setFile(null)}} disabled={reconcile.isPending}/></label><label className="kh-field is-wide">Month<input type="month" value={period} onChange={e=>{setPeriod(e.target.value);setFile(null)}} disabled={reconcile.isPending}/></label></div>
 <label className="kh-field">Filled template<input key={buyer+period} type="file" accept=".csv,text/csv" disabled={reconcile.isPending} onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
 <button className="kh-btn kh-go" disabled={!valid||!file||reconcile.isPending} onClick={()=>reconcile.mutate({buyer,period,file})}>{reconcile.isPending?"Checking…":"Check the bills"}</button>
 {reconcile.isError&&<p className="kh-error" role="alert">{error(reconcile.error)}</p>}
 <p className="kh-note">A match doesn't claim the GST. Mark it under GST after checking. Upload again if you correct a bill.</p></div>
 {q.isFetching&&valid&&<p className="kh-note">Loading the last check…</p>}{q.isError&&<p className="kh-error" role="alert">{error(q.error)}</p>}
 {valid&&q.data?.id!=null&&<><div className="mrpe-card"><div className="mrpe-heading"><div><b>Last check</b><small className="mrpe-sub">{period}, {buyer}</small></div><button className="kh-btn" disabled={report.isPending} onClick={()=>report.mutate({kind:"reconciliation",params:{buyerGstin:buyer,period}})}>Download</button></div>
 <div className="mrpe-row"><span>Match</span><b>{count}</b></div><div className="mrpe-row"><span>Need a look</span><b>{rows.length-count}</b></div>
 <label className="kh-field">Show results<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">All ({rows.length})</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v} ({rows.filter(r=>r.status===k).length})</option>)}</select></label></div>
 <div className="as-cards">{visible.slice(0,200).map((r,i)=><div className="mrpe-card" key={i}><div className="mrpe-heading"><div><b>{r.invoiceNumber}</b><small className="mrpe-sub">{r.supplierGstin||"No supplier GST number"}, {r.invoiceDate}</small></div><span className={"as-tag "+(r.status==="MATCHED_REVIEW_REQUIRED"?"as-good":"as-warn")}>{labels[r.status]}</span></div><div className="mrpe-row"><span>Here {cash(r.bookTotal)}</span><span>GSTR-2B {cash(r.statementTotal)}</span></div><div className="mrpe-row"><span>GST here {cash(r.bookTax)}</span><span>GST there {cash(r.statementTax)}</span></div></div>)}</div>{visible.length>200&&<p className="kh-note">Showing the first 200. Download for all of them.</p>}</>}
 {report.isError&&<p className="kh-error" role="alert">{error(report.error)}</p>}
 </>;
}
MrpAccounting.propTypes={locationId:PropTypes.string.isRequired};
