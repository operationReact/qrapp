import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { hasRole, ROLE } from "@/lib/roles";
import { rupees } from "@/lib/expenseBills";
import { getCatalogProducts, getMrpPurchases, getMrpBatches, getMrpTerms, getMrpMargins, readMrpBill, receiveMrpPurchase, reviewMrpItc, saveMrpTerms } from "@/services/mrp-product-service";
import MrpAccounting from "./MrpAccounting";
import "@/styles/mrp-margin-engine.css";

const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const line=()=>({productId:"",batchCode:"",expiryDate:"",quantity:"",grossCost:"",inputTax:"",hsn:"",description:""});
const draft=()=>({supplier:"",supplierGstin:"",buyerGstin:"",invoiceNumber:"",invoiceDate:today(),invoiceTotal:"",lines:[line()]});
const error=e=>e?.response?.data?.message||e?.response?.data?.error||"Unable to complete the request. Check the details and try again.";
const cash=n=>n==null?"—":rupees(n);
const paise=n=>Math.round(Number(n||0)*100);
const payload=d=>({...d,invoiceTotal:Number(d.invoiceTotal),lines:d.lines.map(l=>({productId:Number(l.productId),batchCode:l.batchCode,hsn:l.hsn,quantity:Number(l.quantity),grossCost:Number(l.grossCost),inputTax:Number(l.inputTax),expiryDate:l.expiryDate||null}))});
function Total({label,value}) {return <div className="mrpe-row"><span>{label}</span><b>{cash(value)}</b></div>}
Total.propTypes={label:PropTypes.string.isRequired,value:PropTypes.oneOfType([PropTypes.string,PropTypes.number])};
function QueryState({q}) {return q.isLoading?<p className="kh-note" role="status">Loading…</p>:q.isError?<p className="kh-error" role="alert">{error(q.error)}</p>:null}
QueryState.propTypes={q:PropTypes.object.isRequired};
function Field({label,value,change,type="text",required=true,step}) {return <label className="kh-field">{label}<input required={required} type={type} step={step} value={value} onChange={e=>change(e.target.value)}/></label>}
Field.propTypes={label:PropTypes.string.isRequired,value:PropTypes.oneOfType([PropTypes.string,PropTypes.number]).isRequired,change:PropTypes.func.isRequired,type:PropTypes.string,required:PropTypes.bool,step:PropTypes.string};

export default function MrpMarginEngine({locationId,tab}) {
 const {user}=useAuth(),admin=hasRole(user,ROLE.SUPER_ADMIN,locationId);
 return <div className="mrpe">{tab==="purchases"?<Purchases locationId={locationId}/>:tab==="gst"?<Batches locationId={locationId} admin={admin}/>:tab==="margin"?<Margins locationId={locationId}/>:tab==="accounting"?<MrpAccounting key={locationId} locationId={locationId}/>:<Terms locationId={locationId} admin={admin}/>}</div>;
}
MrpMarginEngine.propTypes={locationId:PropTypes.string.isRequired,tab:PropTypes.string.isRequired};

function Purchases({locationId}) {
 const client=useQueryClient(),[d,setD]=useState(draft),[file,setFile]=useState(null),[open,setOpen]=useState(false),[search,setSearch]=useState("");
 const q=useQuery({queryKey:["mrp-purchases",locationId],queryFn:()=>getMrpPurchases(locationId)});
 const products=useQuery({queryKey:["mrp-receive-products",locationId,search],queryFn:()=>getCatalogProducts(locationId,true,{search,size:100,page:0}),enabled:open});
 const options=products.data?.content||[],set=(key,value)=>setD(old=>({...old,[key]:value})),edit=(i,key,value)=>setD(old=>({...old,lines:old.lines.map((l,j)=>i===j?{...l,[key]:value}:l)}));
 const read=useMutation({mutationFn:()=>readMrpBill(locationId,file),onSuccess:r=>{if(r.bill)setD(old=>({...old,supplier:r.vendor||old.supplier,supplierGstin:r.gstin||old.supplierGstin,invoiceNumber:r.billNumber||old.invoiceNumber,invoiceDate:r.date||old.invoiceDate,invoiceTotal:r.total??old.invoiceTotal,lines:r.items?.length?r.items.slice(0,100).map(i=>({...line(),description:i.name||"",quantity:i.quantity??""})):old.lines}))}});
 const receive=useMutation({mutationFn:()=>receiveMrpPurchase(locationId,payload(d),file),onSuccess:()=>{setD(draft());setFile(null);setOpen(false);["mrp-purchases","mrp-batches","mrp-products","mrp-product-summary","mrp-margins"].forEach(key=>client.invalidateQueries({queryKey:[key]}))}});
 const total=d.lines.reduce((s,l)=>s+paise(l.grossCost),0),valid=total>0&&total===paise(d.invoiceTotal)&&d.lines.every(l=>l.productId&&l.batchCode&&Number.isInteger(Number(l.quantity))&&Number(l.quantity)>0&&Number(l.grossCost)>0&&l.inputTax!==""&&Number(l.inputTax)>=0&&Number(l.inputTax)<Number(l.grossCost)&&/^\d{4,8}$/.test(l.hsn));
 return <><div className="mrpe-heading"><div><h2 className="kh-h">Purchase bills</h2><p className="kh-note">Receive stock against verified supplier invoices.</p></div>{!open&&<button className="kh-btn kh-go" onClick={()=>setOpen(true)}>+ Purchase</button>}</div>
 {open&&<form className="mrpe-card" onSubmit={e=>{e.preventDefault();if(valid)receive.mutate()}}>
 <label className="kh-field">Supplier invoice (PDF or photo)<input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={e=>{setFile(e.target.files?.[0]||null);read.reset()}}/></label>
 <button type="button" className="kh-btn" disabled={!file||read.isPending||receive.isPending} onClick={()=>read.mutate()}>{read.isPending?"Reading bill…":"Read bill with AI"}</button>
 {read.isSuccess&&<p className="kh-note">{read.data.bill?"Verify products, amounts, GST, quantities and batches against the original.":"No bill recognized. Enter the details manually."}</p>}{read.isError&&<p className="kh-error" role="alert">{error(read.error)}</p>}
 <div className="mrpe-fields">{[["supplier","Supplier"],["supplierGstin","Supplier GSTIN"],["buyerGstin","Purchaser GSTIN"],["invoiceNumber","Invoice number"],["invoiceDate","Invoice date","date"],["invoiceTotal","Invoice total (₹)","number"]].map(([k,label,type])=><Field key={k} label={label} type={type} value={d[k]} change={v=>set(k,v)} required={!k.endsWith("Gstin")} step={type==="number"?"0.01":undefined}/>)}</div>
 <Field label="Find catalog product" value={search} change={setSearch} required={false}/><QueryState q={products}/>
 {d.lines.map((l,i)=><div className="mrpe-line" key={i}><div className="mrpe-heading"><b>{l.description||"Purchase line "+(i+1)}</b>{d.lines.length>1&&<button type="button" className="kh-link" onClick={()=>setD(old=>({...old,lines:old.lines.filter((_,j)=>j!==i)}))}>Remove</button>}</div>
 <label className="kh-field">Match product<select required value={l.productId} onChange={e=>edit(i,"productId",e.target.value)}><option value="">Choose catalog product</option>{l.productId&&!options.some(p=>String(p.id)===String(l.productId))&&<option value={l.productId}>Selected product #{l.productId}</option>}{options.map(p=><option key={p.id} value={p.id}>{p.name} {p.brand||""}</option>)}</select></label>
 <div className="mrpe-fields">{[["quantity","Units received","number"],["batchCode","Batch code"],["expiryDate","Expiry date","date"],["grossCost","Line total incl. GST (₹)","number"],["inputTax","Line GST amount (₹)","number"],["hsn","HSN code"]].map(([k,label,type])=><Field key={k} label={label} type={type} step={["grossCost","inputTax"].includes(k)?"0.01":undefined} required={k!=="expiryDate"} value={l[k]} change={v=>edit(i,k,v)}/>)}</div></div>)}
 <button type="button" className="kh-btn" disabled={d.lines.length>=100} onClick={()=>setD(old=>({...old,lines:[...old.lines,line()]}))}>+ Add line</button><Total label="Line total" value={total/100}/><Total label="Invoice total" value={d.invoiceTotal}/>
 {!valid&&<p className="kh-note">Enter actual inclusive cost and tax for every line. Totals must match the invoice.</p>}{receive.isError&&<p className="kh-error" role="alert">{error(receive.error)}</p>}
 <div className="mrpe-actions"><button type="button" className="kh-btn" disabled={receive.isPending} onClick={()=>setOpen(false)}>Cancel</button><button className="kh-btn kh-go" disabled={!valid||receive.isPending||read.isPending}>{receive.isPending?"Posting…":"Verify & receive stock"}</button></div></form>}
 <QueryState q={q}/>{q.isSuccess&&<div className="as-cards">{q.data.length?q.data.map(r=><div className="kh-row" key={r.id}><span className="kh-main"><span className="kh-name">{r.supplier}</span><span className="kh-sub">{r.invoiceNumber} · {r.invoiceDate} · {r.quantity} units</span></span><span className="kh-end"><b>{cash(r.invoiceTotal)}</b><span className="as-tag">GST {cash(r.inputTax)}</span></span></div>):<p className="kh-empty">No purchase receipts yet.</p>}</div>}</>;
}
Purchases.propTypes={locationId:PropTypes.string.isRequired};

function Batches({locationId,admin}) {
 const client=useQueryClient(),[chosen,setChosen]=useState(null),[evidence,setEvidence]=useState("");
 const q=useQuery({queryKey:["mrp-batches",locationId],queryFn:()=>getMrpBatches(locationId)});
 const review=useMutation({mutationFn:status=>reviewMrpItc(locationId,chosen,{status,evidence}),onSuccess:()=>{setChosen(null);setEvidence("");client.invalidateQueries({queryKey:["mrp-batches",locationId]});client.invalidateQueries({queryKey:["mrp-margins",locationId]})}});
 const totals=(q.data||[]).reduce((t,b)=>({...t,[b.itcStatus]:(t[b.itcStatus]||0)+Number(b.inputTax)}),{});
 return <><div><h2 className="kh-h">GST & purchase batches</h2><p className="kh-note">Verify eligibility against the registered buyer and GSTR-2B. This is not a filed GST return.</p></div><div className="mrpe-card"><Total label="Confirmed eligible ITC" value={totals.ELIGIBLE||0}/><Total label="Pending ITC" value={totals.PENDING||0}/><Total label="Ineligible input tax" value={totals.INELIGIBLE||0}/><p className="kh-note">Latest 500 displayed batches.</p></div><QueryState q={q}/>
 {(q.data||[]).map(b=><div className="mrpe-card" key={b.id}><div className="mrpe-heading"><div><b>{b.name}</b><small className="mrpe-sub">{b.invoiceNumber} · {b.batchCode} · HSN {b.hsn}</small></div><span className={"as-tag "+(b.itcStatus==="PENDING"?"as-warn":"as-good")}>{b.itcStatus}</span></div><div className="mrpe-row"><span>{b.remaining} / {b.quantity} tracked units</span><span>{b.expiryDate?"Expires "+b.expiryDate:"Expiry not recorded"}</span></div><Total label="Gross cost" value={b.grossCost}/><Total label="Input GST" value={b.inputTax}/>
 {admin&&b.itcStatus==="PENDING"&&(chosen===b.id?<><Field label="Reconciliation evidence" value={evidence} change={setEvidence}/><div className="mrpe-actions"><button className="kh-btn" disabled={!evidence.trim()||review.isPending} onClick={()=>review.mutate("INELIGIBLE")}>Ineligible</button><button className="kh-btn kh-go" disabled={!evidence.trim()||!b.buyerGstin||!b.supplierGstin||review.isPending} onClick={()=>review.mutate("ELIGIBLE")}>Confirm eligible</button></div>{review.isError&&<p className="kh-error" role="alert">{error(review.error)}</p>}</>:<button className="kh-link" onClick={()=>{setChosen(b.id);setEvidence("");review.reset()}}>Review ITC</button>)}</div>)}
 {q.isSuccess&&!q.data.length&&<p className="kh-empty">No purchase batches yet.</p>}</>;
}
Batches.propTypes={locationId:PropTypes.string.isRequired,admin:PropTypes.bool.isRequired};

function Margins({locationId}) {
 const [from,setFrom]=useState(today),[to,setTo]=useState(today);
 const q=useQuery({queryKey:["mrp-margins",locationId,from,to],queryFn:()=>getMrpMargins(locationId,from,to),enabled:!!from&&!!to&&from<=to});
 const rows=q.data||[],ready=rows.filter(r=>r.margin!=null),sum=(rs,key)=>rs.reduce((s,r)=>s+Number(r[key]||0),0);
 return <><div><h2 className="kh-h">Gross margin & settlement preview</h2><p className="kh-note">Paid, completed retail lines only. Refunded orders and unverified costs are excluded from confirmed margin.</p></div><div className="mrpe-fields"><Field label="From" type="date" value={from} change={setFrom}/><Field label="To" type="date" value={to} change={setTo}/></div><QueryState q={q}/>
 {q.isSuccess&&<><div className="kh-cover"><div className="kh-compare">Confirmed gross product margin</div><div className="kh-total">{cash(sum(ready,"margin"))}</div><div className="kh-compare">{ready.length} confirmed · {rows.length-ready.length} need review</div></div>
 <div className="mrpe-card"><Total label="Customer collections" value={sum(rows,"sales")}/><Total label="Product output GST" value={sum(rows,"gst")}/><Total label="Verified cost (after ITC)" value={sum(ready,"grossCost")-sum(ready,"credit")}/><Total label="Operator share" value={sum(ready,"operatorShare")}/><Total label="Venue share" value={sum(ready,"venueShare")}/><Total label="Bro & Bro share" value={sum(ready,"platformShare")}/><p className="kh-note">Draft only. No payout or commission GST is posted. Missing terms produce no share calculation.</p></div>
 <div className="as-cards">{rows.map(r=><div className="kh-row" key={r.id}><span className="kh-main"><span className="kh-name">{r.name}</span><span className="kh-sub">{r.orderNumber} · {r.saleDate} · {r.quantity} units</span></span><span className="kh-end"><b>{cash(r.margin)}</b><span className={"as-tag "+(r.status==="READY"?"as-good":"as-warn")}>{r.status}</span></span></div>)}</div>{!rows.length&&<p className="kh-empty">No eligible retail sales for this period.</p>}</>}</>;
}
Margins.propTypes={locationId:PropTypes.string.isRequired};

function Terms({locationId,admin}) {
 const client=useQueryClient(),[t,setT]=useState({effectiveDate:"",operatorPct:"",venuePct:"",platformPct:"",reference:""});
 const q=useQuery({queryKey:["mrp-terms",locationId],queryFn:()=>getMrpTerms(locationId)});
 const total=paise(t.operatorPct)+paise(t.venuePct)+paise(t.platformPct);
 const save=useMutation({mutationFn:()=>saveMrpTerms(locationId,{...t,operatorPct:Number(t.operatorPct),venuePct:Number(t.venuePct),platformPct:Number(t.platformPct)}),onSuccess:()=>client.invalidateQueries({queryKey:["mrp-terms",locationId]})});
 return <><div><h2 className="kh-h">MRP margin sharing rules</h2><p className="kh-note">Effective-dated rules apply only to the draft MRP margin report. Existing settlement fees remain unchanged until separately approved.</p></div>
 {admin&&<form className="mrpe-card" onSubmit={e=>{e.preventDefault();if(total===10000)save.mutate()}}><div className="mrpe-fields">{[["effectiveDate","Effective date","date"],["operatorPct","Operator (%)","number"],["venuePct","Venue (%)","number"],["platformPct","Bro & Bro (%)","number"],["reference","Agreement reference"]].map(([k,label,type])=><Field key={k} label={label} type={type} step={type==="number"?"0.01":undefined} value={t[k]} change={v=>setT(old=>({...old,[k]:v}))}/>)}</div><p className="kh-note">Total {total/100}% · Future effective date required.</p>{save.isError&&<p className="kh-error" role="alert">{error(save.error)}</p>}{save.isSuccess&&<p className="kh-ok">Rules saved.</p>}<button className="kh-btn kh-go" disabled={total!==10000||save.isPending}>Save draft rules</button></form>}
 <QueryState q={q}/>{(q.data||[]).map(r=><div className="mrpe-card" key={r.effectiveDate}><b>Effective {r.effectiveDate}</b><div className="mrpe-row"><span>Operator {r.operatorPct}%</span><span>Venue {r.venuePct}%</span><span>Platform {r.platformPct}%</span></div><p className="kh-note">{r.reference}</p></div>)}</>;
}
Terms.propTypes={locationId:PropTypes.string.isRequired,admin:PropTypes.bool.isRequired};
