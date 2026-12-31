import {useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import {Link} from "@tanstack/react-router";
import {apiClient} from "@/services";
import {categoryName,rupees} from "@/lib/expenseBills";
import {today} from "@/components/admin/ExpenseBills";
import "@/styles/owner-accounting.css";

const base="/api/admin/owner-accounting";
const get=(path,params)=>apiClient.get(base+path,{params}).then(r=>r.data);
const post=(path,data)=>apiClient.post(base+path,data).then(r=>r.data);
const money=v=>rupees(Number(v||0));
const yearStart=()=>{const d=today();return (Number(d.slice(0,4))-(Number(d.slice(5,7))<4?1:0))+"-04-01";};
const sum=rows=>rows.reduce((n,x)=>n+Number(x.amount||0),0);
const expenseCategories=["TECHNOLOGY","MARKETING","PROFESSIONAL","RENT","PAYROLL","UTILITIES","BANK","EQUIPMENT","OTHER"];
const treatments=[["REVIEW_REQUIRED","Needs review"],["OPERATING","Operating expense"],["CAPITAL","Capital purchase"],["INVENTORY","Inventory purchase"],["NON_DEDUCTIBLE","Non-deductible"]];
const treatmentLabel=k=>treatments.find(x=>x[0]===k)?.[1]||k;
const titled=k=>String(k||"").replaceAll("_"," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
function ErrorNotice({query}){return <p className="oa-note" role="alert">Unable to load accounting records. <button type="button" className="oa-link" onClick={()=>query.refetch()}>Retry</button></p>;}
function Kpi({label,value,detail,hero=false}){return <div className={"oa-kpi"+(hero?" oa-hero":"")}><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>;}
function Lines({rows}){return <dl className="oa-rows">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;}
function Download({id}){const [busy,setBusy]=useState(false),[error,setError]=useState(false);async function download(){setBusy(true);setError(false);try{const r=await apiClient.get(base+"/central/"+id+"/attachment",{responseType:"blob"});const url=URL.createObjectURL(r.data),a=document.createElement("a");const disposition=r.headers["content-disposition"]||"";const encoded=disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];a.href=url;a.download=encoded?decodeURIComponent(encoded):"expense-evidence-"+id;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setError(true)}finally{setBusy(false)}}return <><button type="button" className="oa-link" disabled={busy} onClick={download}>{busy?"Downloading…":"Receipt"}</button>{error&&<span role="alert">Could not download</span>}</>;}

export default function OwnerAccounting({userId,locationId,locations,onLocation,locationLedger}){
 const [tab,setTab]=useState("overview"),[range,setRange]=useState(()=>({from:yearStart(),to:today()}));
 const key=["owner-accounting",userId];
 const overview=useQuery({queryKey:[...key,"overview",range],queryFn:()=>get("/overview",range),enabled:tab==="overview"&&range.from<=range.to});
 function capture(id){const loc=locations.find(l=>String(l.id)===String(id));if(loc){onLocation(loc);setTab("capture");}}
 return <div className="oa" data-testid="owner-accounting">
  <header className="oa-header"><div><p>Finance / Accounting</p><h1>Expense accounting</h1></div><span className="oa-scope">Bro &amp; Bro Hospitality LLP · All locations</span></header>
  <nav className="oa-tabs" aria-label="Accounting sections">{[["overview","Overview"],["ledger","Expense ledger"],["tax","Income tax"],["add","Add expense"],["capture","Location bills"]].map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>
  {["overview","ledger"].includes(tab)&&<div className="oa-period"><label>From<input type="date" aria-label="Period start" value={range.from} max={range.to} onChange={e=>e.target.value&&setRange(r=>({...r,from:e.target.value}))}/></label><label>To<input type="date" aria-label="Period end" value={range.to} min={range.from} max={today()} onChange={e=>e.target.value&&setRange(r=>({...r,to:e.target.value}))}/></label><button type="button" className="oa-btn" onClick={()=>setRange({from:yearStart(),to:today()})}>This FY</button></div>}
  {tab==="overview"&&(overview.isPending?<p role="status">Loading finance evidence…</p>:overview.isError?<ErrorNotice query={overview}/>:<Overview data={overview.data} onTab={setTab}/>)}
  {tab==="ledger"&&<Ledger key={range.from+range.to} range={range} queryKey={key} onLocation={capture}/>}
  {tab==="tax"&&<Tax queryKey={key}/>}
  {tab==="add"&&<CentralExpense key="central" queryKey={key} onSaved={()=>setTab("ledger")} onCapture={()=>setTab("capture")}/>}
  {tab==="capture"&&<><section className="oa-panel"><label>Select food court <select value={locationId??""} onChange={e=>capture(e.target.value)}><option value="">Choose a location</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name||l.title||l.id}</option>)}</select></label><p className="oa-caption">Use the existing bill upload, approval and expense workflow. Do not enter the same payment in central expenses.</p></section>{locationId!=null&&locationLedger}</>}
 </div>;
}

function Overview({data,onTab}){
 const actual=data.locationExpenses.filter(r=>r.scope==="COMPANY"),legacy=data.locationExpenses.filter(r=>r.scope!=="COMPANY"),central=data.centralExpenses;
 const company= sum(actual)+sum(central),operator=sum(legacy),pending=data.pendingBills;
 const direct=data.invoices.filter(r=>r.model==="SELF_OPERATED"),other=data.invoices.filter(r=>r.model!=="SELF_OPERATED");
 const ownInvoice=direct.reduce((n,r)=>n+Number(r.taxableAmount||0),0),gst=data.invoices.reduce((n,r)=>n+Number(r.recordedGst||0),0),otherInvoice=other.reduce((n,r)=>n+Number(r.taxableAmount||0),0);
 const gateway=data.gatewayEvidence||{},payroll=data.payrollEvidence||[];const companyPayroll=payroll.find(r=>r.scope==="COMPANY");
 const categories=new Map();[...actual,...central].forEach(r=>categories.set(r.category,(categories.get(r.category)||0)+Number(r.amount||0)));
 const sorted=[...categories.entries()].sort((a,b)=>b[1]-a[1]);
 return <>
 <div className="oa-kpis">
  <Kpi label="Own invoice register (ex. GST)" value={money(ownInvoice)} detail="Gross before credit notes"/>
  <Kpi label="Company expense records" value={money(company)} detail="Not all are deductible"/>
  <Kpi label="Recorded invoice GST" value={money(gst)} detail="Not final GST payable"/>
  <Kpi label="Income tax estimate" value="Calculate" detail="Reviewed annual profit required" hero/>
 </div>
 <div className="oa-grid">
  <section className="oa-panel"><h2>Recorded expenses by category</h2>{sorted.length===0?<p className="oa-caption">No company expenses recorded for this period.</p>:sorted.map(([k,v])=><div className="oa-category" key={k}><div><span>{categoryName(k)===k?titled(k):categoryName(k)}</span><b>{money(v)}</b></div><div className="oa-track"><span style={{width:(company?100*v/company:0)+"%"}}/></div></div>)}</section>
  <section className="oa-panel"><h2>Accounting evidence</h2><Lines rows={[["Location expenses (company)",money(sum(actual))],["Head-office expenses",money(sum(central))],["Historical operator expenses",money(operator)],["Other / unclassified invoice value",money(otherInvoice)],["Open supplier bills",String(pending.count)],["Known value of open bills",money(pending.knownAmount)],["Open bills without amount",String(pending.unknownAmount)],["Confirmed Razorpay fees",money(gateway.charges)],["GST on confirmed gateway fees",money(gateway.chargesGst)],["Incomplete bank settlements",String(gateway.incompleteSettlements||0)],["Reviewed company gross payroll (full months)",money(companyPayroll?.gross)]]}/><p className="oa-caption">Operator records are not automatically reclassified as LLP costs. Invoice figures are gross register evidence, not finalized revenue. Gateway and payroll amounts are separate reconciliation evidence, not additional expenses.</p><div className="oa-actions"><Link className="oa-link" to="/admin/settlements">Settlements</Link><Link className="oa-link" to="/admin/gst-sales">GST Filing Centre</Link><button type="button" className="oa-btn" onClick={()=>onTab("ledger")}>View ledger</button><button type="button" className="oa-btn oa-primary" onClick={()=>onTab("tax")}>Estimate income tax</button></div></section>
 </div>
 <section className="oa-panel"><div className="oa-heading"><h2>Reviewed location P&amp;L snapshots</h2><Link className="oa-link" to="/admin/financial-review">Financial review</Link></div>{!data.reviewedCloses.length?<p className="oa-caption">No reviewed closes in the selected period. Reconcile sales, refunds, inventory, payroll, gateway charges and overhead before estimating tax.</p>:<div className="oa-list">{data.reviewedCloses.map(r=><div key={r.id}><span><b>{r.locationName}</b><small>#{r.id} · {r.from} to {r.to}{r.operatorId!=null?" · Operator review":""}</small></span><strong>{money(r.profit)}</strong></div>)}</div>}<p className="oa-caption">Snapshots may cover overlapping periods; they are never summed automatically.{data.reviewsTruncated?" Showing 200 snapshots.":""} Use the accountant-reviewed company P&amp;L as the tax estimator input.</p></section>
 </>;
}

function Ledger({range,queryKey,onLocation}){
 const qc=useQueryClient(),[offset,setOffset]=useState(0),[scope,setScope]=useState("ALL"),[q,setQ]=useState(""),[review,setReview]=useState(null),[reason,setReason]=useState("");
 const query=useQuery({queryKey:[...queryKey,"ledger",range,offset,scope,q],queryFn:()=>get("/ledger",{...range,offset,scope,q})});
 const mutate=useMutation({mutationFn:({id,action,data})=>post("/central/"+id+"/"+action,data),onSuccess:()=>{setReview(null);setReason("");qc.invalidateQueries({queryKey});}});
 function open(row,action){mutate.reset();setReason("");setReview({row,action,treatment:row.treatment});}
 return <><div className="oa-filter"><select aria-label="Expense ownership" value={scope} onChange={e=>{setScope(e.target.value);setOffset(0)}}>{[["ALL","All records"],["COMPANY","Company location expenses"],["OPERATOR_REVIEW","Historical operator records"],["CENTRAL","Head office"]].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><input type="search" placeholder="Search expense, vendor or reference" aria-label="Search expenses" maxLength={120} value={q} onChange={e=>{setQ(e.target.value);setOffset(0)}}/></div>
 {query.isPending?<p role="status">Loading ledger…</p>:query.isError?<ErrorNotice query={query}/>:<section className="oa-panel oa-ledger"><div className="oa-list">{query.data.rows.map(r=><article key={r.source+"-"+r.id} className="oa-expense"><div><b>{r.payee||r.purpose}</b><small>{r.expenseDate} · {r.locationName} · {titled(r.category)}</small><small>{r.reference||r.purpose}</small><span className="oa-tag">{r.voided?"Voided":r.scope==="OPERATOR_REVIEW"?"Operator review":r.source==="CENTRAL"?treatmentLabel(r.treatment):"Location ledger"}</span></div><div className="oa-expense-right"><strong>{money(r.amount)}</strong>{r.source==="CENTRAL"?<div className="oa-actions">{r.attachment&&<Download id={r.id}/>} {!r.voided&&<><button type="button" className="oa-link" onClick={()=>open(r,"review")}>Review</button><button type="button" className="oa-link" onClick={()=>open(r,"void")}>Void</button></>}</div>:<button type="button" className="oa-link" onClick={()=>onLocation(r.locationId)}>Location bills</button>}</div></article>)}</div>{!query.data.rows.length&&<p className="oa-caption">No matching expenses.</p>}<div className="oa-pagination"><button className="oa-btn" disabled={!offset} onClick={()=>setOffset(n=>n-50)}>Previous</button><span>Page {offset/50+1}</span><button className="oa-btn" disabled={!query.data.more} onClick={()=>setOffset(n=>n+50)}>Next</button></div></section>}
 {review&&<section className="oa-panel" role="dialog" aria-label="Review central expense"><h2>{review.action==="void"?"Void central expense":"Review accounting treatment"} #{review.row.id}</h2><form className="oa-form" onSubmit={e=>{e.preventDefault();mutate.mutate({id:review.row.id,action:review.action,data:review.action==="void"?{reason}:{treatment:review.treatment,evidence:reason}});}}>
 {review.action==="review"&&<label>Treatment<select value={review.treatment} onChange={e=>setReview(r=>({...r,treatment:e.target.value}))}>{treatments.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
 <label className="oa-full">{review.action==="void"?"Reason":"Review evidence / accounting reference"}<textarea required maxLength={review.action==="void"?240:500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <div className="oa-actions oa-full"><button className="oa-btn" type="button" onClick={()=>setReview(null)}>Cancel</button><button className="oa-btn oa-primary" disabled={mutate.isPending||!reason.trim()}>Confirm {review.action}</button></div>{mutate.isError&&<p role="alert">Could not save. Refresh the ledger and verify permissions.</p>}</form></section>}
 </>;
}
function CentralExpense({queryKey,onSaved,onCapture}){
 const qc=useQueryClient(),[confirmed,setConfirmed]=useState(false),[error,setError]=useState("");
 const save=useMutation({mutationFn:form=>post("/central",form),onSuccess:()=>{qc.invalidateQueries({queryKey});onSaved()},onError:e=>setError(e.response?.status===409?"An expense or bill with this reference or attachment already exists.":"Expense could not be saved. Verify the fields and file size.")});
 return <section className="oa-panel"><div className="oa-heading"><h2>Record head-office expense</h2><button className="oa-link" type="button" onClick={onCapture}>Record a location bill instead</button></div>
 <form className="oa-form" onSubmit={e=>{e.preventDefault();setError("");const data=new FormData(e.currentTarget);const file=data.get("file");if(file?.size>8*1024*1024){setError("Maximum attachment size is 8 MB.");return;}data.set("centralOnly",String(confirmed));save.mutate(data);}}>
 <label>Expense date<input type="date" required name="expenseDate" defaultValue={today()} max={today()}/></label>
 <label>Category<select name="category">{expenseCategories.map(c=><option key={c} value={c}>{titled(c)}</option>)}</select></label>
 <label>Vendor / payee<input name="payee" maxLength={160} required/></label><label>Unique invoice / payment reference<input name="reference" maxLength={160} required/></label>
 <label>Gross amount incl. non-recoverable GST (₹)<input name="amount" type="number" min=".01" max="999999999999.99" step=".01" required/></label>
 <label>Receipt / supporting document<input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf"/></label>
 <label className="oa-full">Business purpose<textarea name="purpose" maxLength={500} required/></label>
 <label className="oa-full oa-check"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> This is a central expense, not a location bill, payroll entry, or fee already recorded elsewhere.</label>
 <p className="oa-caption oa-full">New central expenses require accounting review. Inventory purchases, capital assets and non-deductible items are not automatically deducted from taxable income.</p>
 {error&&<p className="oa-note oa-full" role="alert">{error}</p>}
 <button className="oa-btn oa-primary oa-full" type="submit" disabled={save.isPending||!confirmed}>{save.isPending?"Saving…":"Save for review"}</button>
 </form></section>;
}
const DEFAULT_TAX={taxYear:2026,bookProfit:"",addBack:"0",deduction:"0",advancePaid:"0"};
function Tax({queryKey}){
 const qc=useQueryClient(),[input,setInput]=useState(DEFAULT_TAX),[evidence,setEvidence]=useState(""),[result,setResult]=useState(null),[error,setError]=useState("");
 const history=useQuery({queryKey:[...queryKey,"tax",input.taxYear],queryFn:()=>get("/tax/estimates",{taxYear:input.taxYear})});
 const estimate=useMutation({mutationFn:data=>post("/tax/calculate",data),onSuccess:r=>{setResult(r);setError("")},onError:()=>setError("Unable to estimate tax. Verify amounts and tax year.")});
 const save=useMutation({mutationFn:data=>post("/tax/estimates",data),onSuccess:r=>{setResult(r.result);setEvidence("");qc.invalidateQueries({queryKey});},onError:()=>setError("Unable to save the estimate. Verify the evidence and amounts.")});
 const working=estimate.isPending||save.isPending;
 const set=(k,v)=>{setInput(p=>({...p,[k]:v}));setResult(null);setError("");save.reset();};
 return <><div className="oa-grid"><section className="oa-panel"><h2>LLP income tax estimate</h2><form className="oa-form" onSubmit={e=>{e.preventDefault();setError("");estimate.mutate(input);}}>
 <label className="oa-full">Tax year<select value={input.taxYear} disabled={working} onChange={e=>set("taxYear",Number(e.target.value))}><option value={2026}>2026–27</option><option value={2025}>2025–26</option></select></label>
 {Object.entries({bookProfit:"Reviewed annual book profit (₹)",addBack:"Add: non-deductible adjustments (₹)",deduction:"Less: additional eligible deductions (₹)",advancePaid:"Advance income tax paid (₹)"}).map(([k,label])=><label className="oa-full" key={k}>{label}<input required disabled={working} type="number" min={k==="bookProfit"?-999999999999.99:0} max="999999999999.99" step=".01" value={input[k]} onChange={e=>set(k,e.target.value)}/></label>)}
 <button type="submit" className="oa-btn oa-primary oa-full" disabled={working||input.bookProfit===""}>{estimate.isPending?"Calculating…":"Calculate tax"}</button></form>
 <p className="oa-caption">Use consolidated annual book profit reviewed by your accountant. Do not claim deductions already reflected in profit. Standard-rate illustration excludes AMT, special-rate income, tax credits other than entered advance payments, penalties and final statutory rounding.</p></section>
 <section className="oa-panel"><h2>Tax reconciliation</h2>{!result?<p className="oa-caption">Enter your annual profit to estimate LLP income tax. Customer GST is not included.</p>:<>
 <Kpi label="Estimated income tax liability" value={money(result.estimatedTax)} detail="Planning estimate, not filed" hero/>
 <Lines rows={[["Taxable profit",money(result.taxableProfit)],["Base income tax (30%)",money(result.baseTax)],["Surcharge",money(result.surcharge)],["Marginal relief",money(result.marginalRelief)],["Cess",money(result.cess)],["Estimated balance",money(result.balance)],["Excess advance (estimate)",money(result.excessAdvance)],["Book profit after estimated income tax",money(result.afterTaxBookProfit)]]}/>
 <form className="oa-form" onSubmit={e=>{e.preventDefault();setError("");save.mutate({input,evidence});}}><label className="oa-full">Reviewed P&amp;L / CA evidence<textarea value={evidence} maxLength={500} required onChange={e=>setEvidence(e.target.value)}/></label><button className="oa-btn oa-primary oa-full" disabled={working||!evidence.trim()}>{save.isPending?"Saving…":"Save estimate snapshot"}</button></form>{save.isSuccess&&<p role="status" className="oa-caption">Saved estimate #{save.data.id}</p>}</>}{error&&<p role="alert" className="oa-note">{error}</p>}</section></div>
 <section className="oa-panel"><h2>Saved estimates · audit history</h2>{history.isPending?<p role="status">Loading estimates…</p>:history.isError?<ErrorNotice query={history}/>:!history.data.length?<p className="oa-caption">No saved estimates for this tax year.</p>:<div className="oa-list">{history.data.map(r=><div key={r.id}><span><b>#{r.id} · {money(r.taxableProfit)} taxable profit</b><small>{r.evidence}</small></span><strong>{money(r.estimatedTax)}</strong></div>)}</div>}</section></>;
}
