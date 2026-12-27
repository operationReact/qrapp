import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { exportMrpAccounting, getMrpReconciliation, reconcileMrpStatement } from "@/services/mrp-product-service";
import { rupees } from "@/lib/expenseBills";

const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const labels={MATCHED_REVIEW_REQUIRED:"Matched · review ITC",AMOUNT_MISMATCH:"Amount mismatch",AVAILABILITY_REVIEW:"Availability review",NO_LOCAL_RECEIPT:"No local receipt",DUPLICATE_RECEIPT:"Duplicate receipt",NOT_IN_UPLOAD:"Not in upload"};
const cash=n=>n==null?"—":rupees(n);
const error=e=>e?.response?.data?.message||"Request failed. Check file format, dates and GSTIN.";
const download=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const header="buyer_gstin,supplier_gstin,invoice_number,invoice_date,invoice_total,input_tax,availability\n";

export default function MrpAccounting({locationId}){
 const client=useQueryClient(),[from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[to,setTo]=useState(today);
 const [buyer,setBuyer]=useState(""),[period,setPeriod]=useState(()=>today().slice(0,7)),[file,setFile]=useState(null),[filter,setFilter]=useState("ALL");
 const valid=/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(buyer)&&/^\d{4}-\d{2}$/.test(period);
 const key=["mrp-reconciliation",locationId,buyer,period];
 const q=useQuery({queryKey:key,queryFn:()=>getMrpReconciliation(locationId,buyer,period),enabled:valid});
 const reconcile=useMutation({mutationFn:({buyer,period,file})=>reconcileMrpStatement(locationId,buyer,period,file),onSuccess:(result,variables)=>{client.setQueryData(["mrp-reconciliation",locationId,variables.buyer,variables.period],result);setFilter("ALL")}});
 const report=useMutation({mutationFn:({kind,params})=>exportMrpAccounting(locationId,kind,params),onSuccess:(blob,v)=>download(blob,"mrp-"+v.kind+"-"+(v.params.period||v.params.from+"-"+v.params.to)+".csv")});
 const rows=q.data?.rows||[],visible=rows.filter(r=>filter==="ALL"||r.status===filter);
 const count=rows.filter(r=>r.status==="MATCHED_REVIEW_REQUIRED").length;
 return <><div><h2 className="kh-h">MRP accounting</h2><p className="kh-note">Location-specific accounting extracts and GSTR-2B invoice matching. Not tax returns or payment instructions.</p></div>
 <div className="mrpe-card"><b>CA reports</b><div className="mrpe-fields"><label className="kh-field">From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="kh-field">To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
 <div className="mrpe-actions">{[["purchases","Purchase & ITC CSV"],["sales","Sales & margin CSV"]].map(([kind,label])=><button className="kh-btn" key={kind} disabled={!from||!to||from>to||report.isPending} onClick={()=>report.mutate({kind,params:{from,to}})}>{label}</button>)}</div><p className="kh-note">Maximum 93 days per export. Purchase records are per batch; invoice totals repeat across batches. Sales extract is paid, completed, non-refunded retail lines only.</p></div>
 <div className="mrpe-card"><b>GSTR-2B reconciliation</b><p className="kh-note">Ask your CA to prepare the B2B invoice totals from the downloaded GSTR-2B in this CSV format. Use one buyer GSTIN and return period per file. Do not include credit notes or amendments as ordinary invoices.</p>
 <button className="kh-link" onClick={()=>download(new Blob([header],{type:"text/csv"}),"mrp-2b-template.csv")}>Download CSV template</button>
 <p className="kh-note">Dates: YYYY-MM-DD. Availability: AVAILABLE, NOT_AVAILABLE or UNKNOWN. Use total invoice value including tax and total input tax (all components).</p>
 <div className="mrpe-fields"><label className="kh-field">Buyer GSTIN<input value={buyer} maxLength={15} onChange={e=>{setBuyer(e.target.value.toUpperCase());setFile(null)}} disabled={reconcile.isPending}/></label><label className="kh-field">Statement month<input type="month" value={period} onChange={e=>{setPeriod(e.target.value);setFile(null)}} disabled={reconcile.isPending}/></label></div>
 <label className="kh-field">Prepared CSV<input key={buyer+period} type="file" accept=".csv,text/csv" disabled={reconcile.isPending} onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
 <button className="kh-btn kh-go" disabled={!valid||!file||reconcile.isPending} onClick={()=>reconcile.mutate({buyer,period,file})}>{reconcile.isPending?"Matching…":"Match invoices"}</button>
 {reconcile.isError&&<p className="kh-error" role="alert">{error(reconcile.error)}</p>}
 <p className="kh-note">A match is evidence for manual ITC review, not approval. Results are saved as a point-in-time snapshot; re-upload after purchase corrections.</p></div>
 {q.isFetching&&valid&&<p className="kh-note">Loading reconciliation…</p>}{q.isError&&<p className="kh-error" role="alert">{error(q.error)}</p>}
 {valid&&q.data?.id!=null&&<><div className="mrpe-card"><div className="mrpe-heading"><div><b>Reconciliation #{q.data.id}</b><small className="mrpe-sub">{period} · {buyer}</small></div><button className="kh-btn" disabled={report.isPending} onClick={()=>report.mutate({kind:"reconciliation",params:{buyerGstin:buyer,period}})}>Export CSV</button></div>
 <div className="mrpe-row"><span>Matched for review</span><b>{count}</b></div><div className="mrpe-row"><span>Discrepancies / unmatched</span><b>{rows.length-count}</b></div>
 <label className="kh-field">Show results<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">All ({rows.length})</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v} ({rows.filter(r=>r.status===k).length})</option>)}</select></label></div>
 <div className="as-cards">{visible.slice(0,200).map((r,i)=><div className="mrpe-card" key={i}><div className="mrpe-heading"><div><b>{r.invoiceNumber}</b><small className="mrpe-sub">{r.supplierGstin||"GSTIN missing"} · {r.invoiceDate}{r.receiptId?" · Receipt #"+r.receiptId:""}</small></div><span className={"as-tag "+(r.status==="MATCHED_REVIEW_REQUIRED"?"as-good":"as-warn")}>{labels[r.status]}</span></div><div className="mrpe-row"><span>Purchase book {cash(r.bookTotal)}</span><span>Statement {cash(r.statementTotal)}</span></div><div className="mrpe-row"><span>Book tax {cash(r.bookTax)}</span><span>Statement tax {cash(r.statementTax)}</span></div></div>)}</div>{visible.length>200&&<p className="kh-note">Showing first 200; export for all rows.</p>}</>}
 {report.isError&&<p className="kh-error" role="alert">{error(report.error)}</p>}
 </>;
}
MrpAccounting.propTypes={locationId:PropTypes.string.isRequired};
