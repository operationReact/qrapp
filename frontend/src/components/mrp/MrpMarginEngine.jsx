import { useState } from "react";
import PropTypes from "prop-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { hasRole, ROLE } from "@/lib/roles";
import { rupees } from "@/lib/expenseBills";
import { getMrpBatches, getMrpMargins, getMrpPurchaseFile, getMrpPurchases, getMrpSetup, getMrpTerms, readMrpBill, receiveMrpPurchase, reviewMrpItc, saveMrpTerms, undoMrpPurchase } from "@/services/mrp-product-service";
import { billLines, gstInside, gstinOk, mrpGstError as error } from "@/lib/mrpGst";
import MrpAccounting from "./MrpAccounting";
import { ProductRates } from "./ProductRates";
import "@/styles/mrp-margin-engine.css";

const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const line=()=>({productId:"",batchCode:"",expiryDate:"",quantity:"",grossCost:"",gstRate:"",inputTax:"",hsn:"",description:""});
const draft=()=>({supplier:"",supplierGstin:"",buyerGstin:"",invoiceNumber:"",invoiceDate:today(),invoiceTotal:"",otherAmount:"",otherTax:"",alreadyOnShelf:false,lines:[line()]});
const STATUS={READY:"Confirmed","STOCK REVIEW":"Cost not known","TAX REVIEW":"GST rate not set","ITC REVIEW":"GST claim to check"};
const CLAIM={PENDING:"To check",ELIGIBLE:"Can claim",INELIGIBLE:"Can't claim"};
const cash=n=>n==null?"—":rupees(n);
const paise=n=>Math.round(Number(n||0)*100);
const payload=d=>({...d,invoiceTotal:Number(d.invoiceTotal),otherAmount:Number(d.otherAmount||0),otherTax:Number(d.otherTax||0),lines:d.lines.map(l=>({productId:Number(l.productId),batchCode:l.batchCode.trim()||null,hsn:l.hsn.trim(),quantity:Number(l.quantity),grossCost:Number(l.grossCost),inputTax:Number(l.inputTax),gstRate:l.gstRate===""?null:Number(l.gstRate),expiryDate:l.expiryDate||null}))});
const useSetup=locationId=>useQuery({queryKey:["mrp-setup",locationId],queryFn:()=>getMrpSetup(locationId)});
function Total({label,value}) {return <div className="mrpe-row"><span>{label}</span><b>{cash(value)}</b></div>}
Total.propTypes={label:PropTypes.string.isRequired,value:PropTypes.oneOfType([PropTypes.string,PropTypes.number])};
function QueryState({q}) {return q.isLoading?<p className="kh-note" role="status">Loading…</p>:q.isError?<p className="kh-error" role="alert">{error(q.error)}</p>:null}
QueryState.propTypes={q:PropTypes.object.isRequired};
function Field({label,value,change,type="text",required=true,step,wide}) {return <label className={"kh-field"+(wide?" is-wide":"")}>{label}<input required={required} type={type} inputMode={type==="number"?"decimal":undefined} min={type==="number"?"0":undefined} step={step} value={value} onChange={e=>change(e.target.value)}/></label>}
Field.propTypes={label:PropTypes.string.isRequired,value:PropTypes.oneOfType([PropTypes.string,PropTypes.number]).isRequired,change:PropTypes.func.isRequired,type:PropTypes.string,required:PropTypes.bool,step:PropTypes.string,wide:PropTypes.bool};

export default function MrpMarginEngine({locationId,tab}) {
 const {user}=useAuth(),admin=hasRole(user,ROLE.SUPER_ADMIN,locationId);
 return <div className="mrpe">{tab==="purchases"?<Purchases locationId={locationId} admin={admin}/>:tab==="gst"?<Batches locationId={locationId} admin={admin}/>:tab==="margin"?<Margins locationId={locationId}/>:tab==="accounting"?<MrpAccounting key={locationId} locationId={locationId}/>:<Terms locationId={locationId} admin={admin}/>}</div>;
}
MrpMarginEngine.propTypes={locationId:PropTypes.string.isRequired,tab:PropTypes.string.isRequired};

function Purchases({locationId,admin}) {
 const client=useQueryClient(),[d,setD]=useState(draft),[file,setFile]=useState(null),[open,setOpen]=useState(false),[undoing,setUndoing]=useState(null);
 const q=useQuery({queryKey:["mrp-purchases",locationId],queryFn:()=>getMrpPurchases(locationId)});
 const setup=useSetup(locationId),products=setup.data?.products||[],rates=setup.data?.rates||[],company=setup.data?.companyGstin;
 const set=(key,value)=>setD(old=>({...old,[key]:value})),change=(i,patch)=>setD(old=>({...old,lines:old.lines.map((l,j)=>i===j?{...l,...patch(l)}:l)}));
 const edit=(i,key,value)=>change(i,l=>{
  const next={...l,[key]:value};
  if(key==="productId"){const p=products.find(x=>String(x.id)===value);if(p&&l.gstRate===""&&p.gstRate!=null)next.gstRate=String(Number(p.gstRate));if(p&&!l.hsn)next.hsn=p.hsnSac||"";}
  return key==="inputTax"?next:{...next,inputTax:["grossCost","gstRate","productId"].includes(key)&&next.gstRate!==""&&next.grossCost!==""?gstInside(next.grossCost,next.gstRate):next.inputTax};
 });
 const refresh=()=>["mrp-purchases","mrp-batches","mrp-products","mrp-product-summary","mrp-margins","mrp-setup","mrp-stock-history"].forEach(key=>client.invalidateQueries({queryKey:[key]}));
 const read=useMutation({mutationFn:()=>readMrpBill(locationId,file),onSuccess:b=>{if(!b.bill)return;const {lines,other}=billLines(b,products);
  setD(old=>({...old,supplier:b.vendor||old.supplier,supplierGstin:b.gstin||old.supplierGstin,buyerGstin:b.buyerGstin||old.buyerGstin,invoiceNumber:b.billNumber||old.invoiceNumber,invoiceDate:b.date||old.invoiceDate,invoiceTotal:b.total??old.invoiceTotal,otherAmount:lines.length?other:old.otherAmount,lines:lines.length?lines:old.lines}))}});
 const receive=useMutation({mutationFn:()=>receiveMrpPurchase(locationId,payload(d),file),onSuccess:()=>{setD(draft());setFile(null);setOpen(false);read.reset();refresh()}});
 const undo=useMutation({mutationFn:id=>undoMrpPurchase(locationId,id),onSuccess:()=>{setUndoing(null);refresh()}});
 const [viewing,setViewing]=useState(null);
 const view=useMutation({mutationFn:id=>getMrpPurchaseFile(locationId,id),onMutate:setViewing,onSuccess:(blob,id)=>{const url=URL.createObjectURL(blob),a=document.createElement("a"),name=q.data?.find(r=>r.id===id)?.fileName||"bill";a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}});
 const notForSale=i=>setD(old=>{const gone=old.lines[i],lines=old.lines.filter((_,j)=>j!==i);return {...old,lines:lines.length?lines:[line()],otherAmount:String((paise(old.otherAmount)+paise(gone.grossCost))/100),otherTax:String((paise(old.otherTax)+paise(gone.inputTax))/100)}});
 const items=d.lines.reduce((s,l)=>s+paise(l.grossCost),0),total=items+paise(d.otherAmount),gap=paise(d.invoiceTotal)-total,adds=items>0&&paise(d.invoiceTotal)>0&&Math.abs(gap)<=100;
 const missing=d.lines.findIndex(l=>!l.productId||!(Number.isInteger(Number(l.quantity))&&Number(l.quantity)>0)||!(Number(l.grossCost)>0)||l.inputTax===""||!(Number(l.inputTax)>=0&&Number(l.inputTax)<Number(l.grossCost))||!/^\d{4,8}$/.test(l.hsn.trim()));
 const valid=adds&&missing<0&&paise(d.otherTax)<=paise(d.otherAmount);
 const ours=company&&d.buyerGstin.trim().toUpperCase()===company,operator=setup.data?.operatingModel==="OPERATOR_MANAGED";
 const claim=!d.buyerGstin.trim()?"No buyer's GST number on this bill, so its GST can't be claimed. It becomes part of your cost."
  :!gstinOk(d.buyerGstin)?"The buyer's GST number needs 15 letters and numbers."
  :!d.supplierGstin.trim()?"Without the supplier's GST number, the GST can't be claimed."
  :company&&!ours&&!operator?"This is not Bro & Bro's GST number, so you can't claim the GST on this bill."
  :"The GST can be claimed once this bill shows in your GSTR-2B.";
 return <><div className="mrpe-heading"><div><h2 className="kh-h">Purchase bills</h2><p className="kh-note">Add the supplier's bill. The packs go into stock and each one gets its real cost.</p></div>{!open&&<button className="kh-btn kh-go" onClick={()=>setOpen(true)}>Add a bill</button>}</div>
 {open&&<form className="mrpe-card" onSubmit={e=>{e.preventDefault();if(valid)receive.mutate()}}>
 <label className="kh-field">Bill (PDF or photo)<input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={e=>{setFile(e.target.files?.[0]||null);read.reset()}}/></label>
 <button type="button" className="kh-btn" disabled={!file||!setup.isSuccess||read.isPending||receive.isPending} onClick={()=>read.mutate()}>{read.isPending?"Reading the bill…":"Fill in from the bill"}</button>
 {read.isSuccess&&<p className="kh-note">{read.data.bill?["Check every line against the bill before you save.",...(read.data.warnings||[])].join(" "):"This doesn't look like a bill. Enter the details yourself."}</p>}{read.isError&&<p className="kh-error" role="alert">{error(read.error)}</p>}
 <div className="mrpe-fields">{[["supplier","Supplier"],["invoiceNumber","Bill number"],["invoiceDate","Bill date","date"],["invoiceTotal","Bill total (₹)","number"],["supplierGstin","Supplier's GST number"],["buyerGstin","Buyer's GST number"]].map(([k,label,type])=><Field key={k} label={label} type={type} value={d[k]} change={v=>set(k,k.endsWith("Gstin")?v.replace(/\s/g,"").toUpperCase():v)} required={!k.endsWith("Gstin")} wide={k.endsWith("Gstin")} step={type==="number"?"0.01":undefined}/>)}</div>
 {setup.isSuccess&&<p className={"mrpe-claim"+(ours&&d.supplierGstin?" is-good":"")}>{claim}{company&&!d.buyerGstin&&<button type="button" className="kh-link" onClick={()=>set("buyerGstin",company)}>Our number is on it</button>}</p>}
 <QueryState q={setup}/>
 {d.lines.map((l,i)=>{const p=products.find(x=>String(x.id)===String(l.productId)),differs=p?.gstRate!=null&&!p.missing&&l.gstRate!==""&&Number(p.gstRate)!==Number(l.gstRate);return <div className="mrpe-line" key={i}><div className="mrpe-heading"><b>{l.description||"Item "+(i+1)}</b><span className="mrpe-links">{Number(l.grossCost)>0&&<button type="button" className="kh-link" onClick={()=>notForSale(i)}>Not for sale</button>}{d.lines.length>1&&<button type="button" className="kh-link" onClick={()=>setD(old=>({...old,lines:old.lines.filter((_,j)=>j!==i)}))}>Remove</button>}</span></div>
 <label className="kh-field">Product<select required value={l.productId} onChange={e=>edit(i,"productId",e.target.value)}><option value="">Choose the product</option>{products.map(x=><option key={x.id} value={x.id}>{[x.name,x.brand,x.pack].filter(Boolean).join(", ")}</option>)}</select></label>
 <div className="mrpe-fields"><Field label="Packs" type="number" value={l.quantity} change={v=>edit(i,"quantity",v)}/><Field label="Paid for them, with GST (₹)" type="number" step="0.01" value={l.grossCost} change={v=>edit(i,"grossCost",v)}/>
 <label className="kh-field">GST rate<select required value={l.gstRate} onChange={e=>edit(i,"gstRate",e.target.value)}><option value="">Choose</option>{rates.map(x=><option key={x.id} value={String(Number(x.rate))}>{Number(x.rate)}%</option>)}{l.gstRate!==""&&!rates.some(x=>Number(x.rate)===Number(l.gstRate))&&<option value={l.gstRate}>{l.gstRate}%</option>}</select></label>
 <Field label="GST in it (₹)" type="number" step="0.01" value={l.inputTax} change={v=>edit(i,"inputTax",v)}/><Field label="HSN code" value={l.hsn} change={v=>edit(i,"hsn",v)}/><Field label="Expiry, if printed" type="date" required={false} value={l.expiryDate} change={v=>edit(i,"expiryDate",v)}/><Field label="Batch, if printed" required={false} value={l.batchCode} change={v=>edit(i,"batchCode",v)}/></div>
 {Number(l.quantity)>0&&Number(l.grossCost)>0&&<p className="kh-note">{cash(paise(l.grossCost)/100/Number(l.quantity))} each, with GST.</p>}
 {differs&&<p className="mrpe-claim">This bill says {l.gstRate}% GST, but {p.name} is sold at {Number(p.gstRate)}%. Check which is right.</p>}</div>})}
 <button type="button" className="kh-btn" disabled={d.lines.length>=100} onClick={()=>setD(old=>({...old,lines:[...old.lines,line()]}))}>Add another item</button>
 <div className="mrpe-fields"><Field label="Delivery and things not for sale (₹)" type="number" step="0.01" required={false} value={d.otherAmount} change={v=>set("otherAmount",v)}/><Field label="GST in that (₹)" type="number" step="0.01" required={false} value={d.otherTax} change={v=>set("otherTax",v)}/></div>
 <label className="mrpe-check"><input type="checkbox" checked={d.alreadyOnShelf} onChange={e=>set("alreadyOnShelf",e.target.checked)}/><span>These packs are already in stock<small>Adds their cost without adding the packs again.</small></span></label>
 <div className="mrpe-sum"><Total label="Items and other" value={total/100}/><Total label="Bill total" value={d.invoiceTotal||0}/></div>
 {!valid&&<p className="kh-note">{missing>=0?`Finish item ${missing+1}: product, packs, amount, GST and HSN.`:!adds?gap>0?`${cash(gap/100)} of the bill is not entered yet.`:`The items are ${cash(-gap/100)} more than the bill.`:"The GST on other things can't be more than their amount."}</p>}{receive.isError&&<p className="kh-error" role="alert">{error(receive.error)}</p>}
 <div className="mrpe-actions"><button type="button" className="kh-btn" disabled={receive.isPending} onClick={()=>setOpen(false)}>Close</button><button className="kh-btn kh-go" disabled={!valid||receive.isPending||read.isPending}>{receive.isPending?"Saving…":d.alreadyOnShelf?"Save the cost":"Add to stock"}</button></div></form>}
 <QueryState q={q}/>{q.isSuccess&&(q.data.length?<div className="as-cards">{q.data.map(r=><div key={r.id} className="mrpe-bill"><div className="kh-row"><span className="kh-main"><span className="kh-name">{r.supplier}</span><span className="kh-sub">{r.invoiceNumber}, {r.invoiceDate}, {r.quantity} packs</span></span><span className="kh-end"><b>{cash(r.invoiceTotal)}</b><span className="as-tag">GST {cash(r.inputTax)}</span></span></div>
 <div className="mrpe-links">{r.fileName&&<button type="button" className="kh-link" disabled={view.isPending} onClick={()=>view.mutate(r.id)}>{view.isPending&&viewing===r.id?"Opening…":"Download bill"}</button>}{admin&&r.untouched&&undoing!==r.id&&<button type="button" className="kh-link" onClick={()=>{undo.reset();setUndoing(r.id)}}>Undo</button>}</div>
 {view.isError&&viewing===r.id&&<p className="kh-error" role="alert">{error(view.error)}</p>}
 {undoing===r.id&&<div className="mrpe-undo"><p className="kh-note">Take these {r.quantity} packs back out of stock and remove this bill? You can then enter it again.</p>{undo.isError&&<p className="kh-error" role="alert">{error(undo.error)}</p>}<div className="mrpe-actions"><button type="button" className="kh-btn" disabled={undo.isPending} onClick={()=>setUndoing(null)}>Keep it</button><button type="button" className="kh-btn kh-go" disabled={undo.isPending} onClick={()=>undo.mutate(r.id)}>{undo.isPending?"Undoing…":"Undo this bill"}</button></div></div>}</div>)}</div>:!open&&<p className="kh-empty"><b>No bills yet</b>Without a bill, the app can't work out what you really earn on each pack.</p>)}</>;
}
Purchases.propTypes={locationId:PropTypes.string.isRequired,admin:PropTypes.bool.isRequired};

function Batches({locationId,admin}) {
 const client=useQueryClient(),[chosen,setChosen]=useState(null),[evidence,setEvidence]=useState("");
 const q=useQuery({queryKey:["mrp-batches",locationId],queryFn:()=>getMrpBatches(locationId)});
 const review=useMutation({mutationFn:status=>reviewMrpItc(locationId,chosen,{status,evidence}),onSuccess:()=>{setChosen(null);setEvidence("");client.invalidateQueries({queryKey:["mrp-batches",locationId]});client.invalidateQueries({queryKey:["mrp-margins",locationId]})}});
 const setup=useSetup(locationId),saved=()=>["mrp-setup","mrp-products","mrp-margins"].forEach(key=>client.invalidateQueries({queryKey:[key]}));
 const totals=(q.data||[]).reduce((t,b)=>({...t,[b.itcStatus]:(t[b.itcStatus]||0)+Number(b.inputTax)}),{});
 return <><QueryState q={setup}/>{setup.isSuccess&&(admin?<ProductRates setup={setup.data} locationId={locationId} onSaved={saved}/>:setup.data.products.some(p=>p.missing)&&<p className="mg-alert">Some products have no GST rate, so they are billed at 5%. Ask the super admin to set them.</p>)}
 <div><h2 className="kh-h">GST paid on your bills</h2><p className="kh-note">You can claim it back only when the bill has your GST number and shows in your GSTR-2B.</p></div><div className="mrpe-card"><Total label="Can claim" value={totals.ELIGIBLE||0}/><Total label="Still to check" value={totals.PENDING||0}/><Total label="Can't claim, part of your cost" value={totals.INELIGIBLE||0}/>{q.data?.length===500&&<p className="kh-note">Counts the latest 500 purchases.</p>}</div><QueryState q={q}/>
 {(q.data||[]).map(b=><div className="mrpe-card" key={b.id}><div className="mrpe-heading"><div><b>{b.name}</b><small className="mrpe-sub">Bill {b.invoiceNumber}, HSN {b.hsn}</small></div><span className={"as-tag "+(b.itcStatus==="PENDING"?"as-warn":b.itcStatus==="ELIGIBLE"?"as-good":"")}>{CLAIM[b.itcStatus]}</span></div><div className="mrpe-row"><span>{b.remaining} of {b.quantity} packs left{Number(b.writtenOff)>0?`, ${b.writtenOff} damaged or missing`:""}</span><span>{b.expiryDate?"Expires "+b.expiryDate:"No expiry entered"}</span></div><Total label="Paid, with GST" value={b.grossCost}/><Total label="GST in it" value={b.inputTax}/>
 {b.itcEvidence&&<p className="kh-note">{b.itcEvidence}</p>}
 {admin&&Number(b.inputTax)>0&&b.buyerGstin&&b.supplierGstin&&(chosen===b.id?<><Field label="How did you check? For example, in GSTR-2B for December" value={evidence} change={setEvidence}/><div className="mrpe-actions"><button className="kh-btn" disabled={!evidence.trim()||b.itcStatus==="INELIGIBLE"||review.isPending} onClick={()=>review.mutate("INELIGIBLE")}>Can't claim</button><button className="kh-btn kh-go" disabled={!evidence.trim()||b.itcStatus==="ELIGIBLE"||review.isPending} onClick={()=>review.mutate("ELIGIBLE")}>Can claim</button></div>{review.isError&&<p className="kh-error" role="alert">{error(review.error)}</p>}</>:<button className="kh-link" onClick={()=>{setChosen(b.id);setEvidence("");review.reset()}}>{b.itcStatus==="PENDING"?"Check this GST":"Change"}</button>)}</div>)}
 {q.isSuccess&&!q.data.length&&<p className="kh-empty">No purchase bills yet.</p>}</>;
}
Batches.propTypes={locationId:PropTypes.string.isRequired,admin:PropTypes.bool.isRequired};

function Margins({locationId}) {
 const [from,setFrom]=useState(today),[to,setTo]=useState(today);
 const q=useQuery({queryKey:["mrp-margins",locationId,from,to],queryFn:()=>getMrpMargins(locationId,from,to),enabled:!!from&&!!to&&from<=to});
 const rows=q.data||[],ready=rows.filter(r=>r.margin!=null),shared=ready.filter(r=>r.platformShare!=null),sum=(rs,key)=>rs.reduce((s,r)=>s+Number(r[key]||0),0);
 return <><div><h2 className="kh-h">Profit on MRP products</h2><p className="kh-note">Counts paid and completed orders. Refunded orders and pre-orders are left out.</p></div><div className="mrpe-fields"><Field label="From" type="date" value={from} change={setFrom}/><Field label="To" type="date" value={to} change={setTo}/></div><QueryState q={q}/>
 {q.isSuccess&&<><div className="kh-cover"><div className="kh-compare">Confirmed profit</div><div className="kh-total">{cash(sum(ready,"margin"))}</div><div className="kh-compare">{ready.length} confirmed{rows.length>ready.length?`, ${rows.length-ready.length} need something first`:""}</div></div>
 <div className="mrpe-card"><Total label="Customers paid" value={sum(rows,"sales")}/><Total label="GST in that" value={sum(rows,"gst")}/><Total label="Your cost of the confirmed ones" value={sum(ready,"grossCost")-sum(ready,"credit")}/>{shared.length>0?<><Total label="Operator's share" value={sum(shared,"operatorShare")}/><Total label="Venue's share" value={sum(shared,"venueShare")}/><Total label="Bro & Bro's share" value={sum(shared,"platformShare")}/></>:ready.length>0&&<p className="kh-note">No sharing rule covers these days, so nothing is split.</p>}<p className="kh-note">Profit is the price without GST, less your cost. The online payment fee is not taken out. This is a preview: no payout uses it yet.</p></div>
 {rows.length>0&&<div className="as-cards">{rows.map(r=><div className="kh-row" key={r.id}><span className="kh-main"><span className="kh-name">{r.name}</span><span className="kh-sub">{r.orderNumber}, {r.saleDate}, {r.quantity} {Number(r.quantity)===1?"pack":"packs"}</span></span><span className="kh-end"><b>{cash(r.margin)}</b><span className={"as-tag "+(r.status==="READY"?"as-good":"as-warn")}>{STATUS[r.status]||r.status}</span></span></div>)}</div>}{rows.some(r=>r.status==="STOCK REVIEW")&&<p className="kh-note">“Cost not known” means the pack was in stock before its bill was entered. Add the bill under Purchases and tick “already in stock”; later sales will then count.</p>}{!rows.length&&<p className="kh-empty">No MRP products sold in these days.</p>}</>}</>;
}
Margins.propTypes={locationId:PropTypes.string.isRequired};

function Terms({locationId,admin}) {
 const client=useQueryClient(),[t,setT]=useState({effectiveDate:"",operatorPct:"",venuePct:"",platformPct:"",reference:""});
 const q=useQuery({queryKey:["mrp-terms",locationId],queryFn:()=>getMrpTerms(locationId)});
 const total=paise(t.operatorPct)+paise(t.venuePct)+paise(t.platformPct);
 const save=useMutation({mutationFn:()=>saveMrpTerms(locationId,{...t,operatorPct:Number(t.operatorPct),venuePct:Number(t.venuePct),platformPct:Number(t.platformPct)}),onSuccess:()=>{client.invalidateQueries({queryKey:["mrp-terms",locationId]});setT({effectiveDate:"",operatorPct:"",venuePct:"",platformPct:"",reference:""})}});
 return <><div><h2 className="kh-h">Who shares the profit</h2><p className="kh-note">Splits the profit on MRP products, not the sale price. It shows in the Profit tab only: operators are still paid by their current agreement.</p></div>
 {admin&&<form className="mrpe-card" onSubmit={e=>{e.preventDefault();if(total===10000)save.mutate()}}><div className="mrpe-fields">{[["effectiveDate","Starts on","date"],["operatorPct","Operator (%)","number"],["venuePct","Venue (%)","number"],["platformPct","Bro & Bro (%)","number"],["reference","Agreement name or number"]].map(([k,label,type])=><Field key={k} wide={k==="reference"} label={label} type={type} step={type==="number"?"0.01":undefined} value={t[k]} change={v=>setT(old=>({...old,[k]:v}))}/>)}</div><p className="kh-note">{total===10000?"Adds up to 100%.":`Adds up to ${total/100}%. It must be 100%.`} Starts tomorrow or later.</p>{save.isError&&<p className="kh-error" role="alert">{error(save.error)}</p>}{save.isSuccess&&<p className="kh-ok">Rule saved.</p>}<button className="kh-btn kh-go" disabled={total!==10000||save.isPending}>Save rule</button></form>}
 <QueryState q={q}/>{q.isSuccess&&!q.data.length&&<p className="kh-empty"><b>No rule yet</b>{admin?"Until you add one, the profit is not split.":"Only the super admin can add one."}</p>}{(q.data||[]).map(r=><div className="mrpe-card" key={r.effectiveDate}><b>From {r.effectiveDate}</b><div className="mrpe-row"><span>Operator {r.operatorPct}%</span><span>Venue {r.venuePct}%</span><span>Bro &amp; Bro {r.platformPct}%</span></div><p className="kh-note">{r.reference}</p></div>)}</>;
}
Terms.propTypes={locationId:PropTypes.string.isRequired,admin:PropTypes.bool.isRequired};
