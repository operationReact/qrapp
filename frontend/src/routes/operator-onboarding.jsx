import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import axios from "axios";
import { baseURL } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ClipboardCheck, LockKeyhole, MapPin, ShieldCheck, Store } from "lucide-react";
import "@/styles/operator-onboarding.css";

export const Route=createFileRoute("/operator-onboarding")({component:Onboarding});
const client=axios.create({baseURL,timeout:20000});
const prefix="/api/public/operator-onboarding/";
const types=[["SOLE_PROPRIETOR","Sole proprietorship"],["PARTNERSHIP","Partnership"],["LLP","LLP"],["PRIVATE_LIMITED","Private limited company"],["OTHER","Other"]];
function Onboarding(){
 const [link]=useState(()=>{const p=new URLSearchParams(window.location.hash.slice(1));return {token:p.get("token")||"",activation:p.get("mode")==="activate"};});
 const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const [form,setForm]=useState({legalName:"",tradeName:"",businessType:"",businessAddress:"",gstin:"",fssai:"",accountHolder:"",bankName:"",accountNumber:"",confirmAccountNumber:"",ifsc:"",declaration:false});
 const [step,setStep]=useState(0);
 const [password,setPassword]=useState(""),[repeat,setRepeat]=useState(""),[accepted,setAccepted]=useState(false);
 useEffect(()=>{
   // An activation invitation may be opened in the same tab after application submission.
   // Fragment-only navigation does not remount this route. Reload to clear the old form,
   // agreement acceptance and token before consuming the new single-use invitation.
   const onNewInvitation=()=>{if(window.location.hash)window.location.reload();};
   window.addEventListener("hashchange",onNewInvitation);
   return ()=>window.removeEventListener("hashchange",onNewInvitation);
 },[]);
 useEffect(()=>{
   let active=true;
   // Fragment never goes to the server or referrer; remove it from the browser address.
   if(window.location.hash)window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
   if(!/^[A-Za-z0-9_-]{43}$/.test(link.token)){setLoading(false);setError("This link is missing or invalid. Ask Bro & Bro for a new invitation.");return;}
   client.post(prefix+(link.activation?"activation":"application"),{token:link.token}).then(r=>{
     if(!active)return;setData(r.data);
     if(!link.activation)setForm({legalName:r.data.legal_name||r.data.invited_business||"",tradeName:r.data.trade_name||"",businessType:r.data.business_type||"",businessAddress:r.data.business_address||"",gstin:r.data.gstin||"",fssai:r.data.fssai||"",accountHolder:"",bankName:"",accountNumber:"",confirmAccountNumber:"",ifsc:"",declaration:false});
   }).catch(()=>{if(active)setError("This link has expired, already been used, or was revoked. Ask the Super Admin to issue a new link.");}).finally(()=>{if(active)setLoading(false);});
   return ()=>{active=false;};
 },[link]);
 const [downloaded,setDownloaded]=useState(false);
 const downloadAgreement=async()=>{setError("");try{const r=await client.post(prefix+"agreement-pdf",{token:link.token},{responseType:"blob"});const url=URL.createObjectURL(r.data);const a=document.createElement("a");a.href=url;a.download=data.agreementReference+"-executed.pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);setDownloaded(true);}catch{setError("Unable to download the agreement. Contact Bro & Bro.");}};
 const lastStep=link.activation?2:3;
 const change=(k,v)=>setForm(f=>({...f,[k]:v}));
 const submit=async e=>{
   e.preventDefault();setError("");
   if(!link.activation&&step===2&&form.accountNumber!==form.confirmAccountNumber){setError("Account numbers do not match.");return;}
   if(step<lastStep){setStep(step+1);return;}
   setBusy(true);
   try{
     if(link.activation){if(password!==repeat)throw new Error("Passwords do not match.");await client.post(prefix+"activate",{token:link.token,password,accepted,agreementHash:data.agreementHash||null});setPassword("");setRepeat("");}
     else await client.post(prefix+"submit",{...form,token:link.token});
     setDone(true);setForm(f=>({...f,accountNumber:"",confirmAccountNumber:""}));
   }catch(ex){setError(ex.response?.data?.message||ex.response?.data?.detail||(!ex.response&&ex.message==="Passwords do not match."?ex.message:"Unable to complete this request. Check your information or contact the Super Admin."));}
   finally{setBusy(false);}
 };
 const steps=link.activation?["Welcome","Agreement","Set password"]:["Welcome","Business","Payout bank","Review"];
 const heading=link.activation?["Your admin account is ready","Review your agreement","Secure your account"]:["Welcome to Bro & Bro","Tell us about your business","Set up your payout account","Review your application"];
 const descriptions=link.activation?["Activate your access to the assigned food court.","Confirm the commercial terms approved by Bro & Bro.","Create a private password for Operator Login."]:["You're invited to manage a Bro & Bro food court.","Complete your business profile.","Enter the bank account where your settlements should be paid.","Check your details before sending them for approval."];
 const details=[["Legal business name",form.legalName],["Trade name",form.tradeName||"Not provided"],["Business type",types.find(([v])=>v===form.businessType)?.[1]],["Business address",form.businessAddress],["GSTIN",form.gstin||"Not provided"],["FSSAI number",form.fssai||"Not provided"]];
 useEffect(()=>{if(data)window.scrollTo({top:0,behavior:"instant"});},[step]);
 const goBack=()=>{setError("");setStep(n=>Math.max(0,n-1));};
 return <main className="bb-onboard"><meta name="referrer" content="no-referrer"/>
 <div className="bb-onboard-wrap">
 <header className="bb-onboard-brand"><img src="/bro-logo.png" alt="Bro & Bro"/><span className="bb-onboard-secure"><ShieldCheck size={16}/> Secure invitation</span></header>
 <div className={"bb-onboard-layout"+(step>0?" bb-onboard-compact":"")}>
 <aside className="bb-onboard-aside">
 <div className="bb-onboard-aside-top"><span className="bb-onboard-eyebrow">FOOD COURT OPERATIONS</span><h2>Great food. <br/>Better together.</h2><p>Everything you need to get started as a location administrator.</p></div>
 {data&&<div className="bb-onboard-location"><span className="bb-onboard-location-icon"><Store size={22}/></span><div><small>YOUR ASSIGNED FOOD COURT</small><strong>{data.locationName}</strong><span><MapPin size={13}/> Location Admin access</span></div></div>}
 <div className="bb-onboard-aside-bottom"><LockKeyhole size={18}/><span>Private invitation. Access is limited to your assigned location.</span></div>
 </aside>
 <section className="bb-onboard-panel" aria-label="Food court operator onboarding">
 {loading?<div className="bb-onboard-state" role="status"><ShieldCheck size={36}/><h1>Checking your invitation</h1><p>Verifying the secure link…</p></div>:done?<div className="bb-onboard-state" role="status"><CheckCircle2 size={46}/><span className="bb-onboard-eyebrow">ALL SET</span><h1>{link.activation?"Your account is active":"Application submitted"}</h1><p>{link.activation?"Sign in using Operator Login with your invited WhatsApp number and new password. Your assigned food court admin dashboard is ready.":"Bro & Bro will review your application and send a separate activation link after approval."}</p>{link.activation?<a className="bb-onboard-primary" href="/login">Continue to Operator Login <ArrowRight size={18}/></a>:<div className="bb-onboard-note"><ClipboardCheck size={20}/> Next: application review and account activation.</div>}</div>:<>
 {data&&<nav aria-label="Onboarding progress" className="bb-onboard-steps" style={{gridTemplateColumns:"repeat("+steps.length+",minmax(0,1fr))"}}>{steps.map((label,i)=><div key={label} className={i===step?"current":i<step?"complete":""} aria-current={i===step?"step":undefined}><span>{i<step?<Check size={14}/>:i+1}</span><small>{label}</small></div>)}</nav>}
 <div className="bb-onboard-heading"><span className="bb-onboard-eyebrow">{data?"STEP "+(step+1)+" OF "+steps.length:"INVITATION"}</span><h1>{data?heading[step]:"Unable to open invitation"}</h1><p>{data?descriptions[step]:"Contact your Bro & Bro administrator for a new secure link."}</p></div>
 {error&&<div role="alert" className="bb-onboard-alert">{error}</div>}
 {data&&<form className="bb-onboard-form" onSubmit={submit}>
 {step===0&&<>
 <div className="bb-onboard-invite"><div className="bb-onboard-invite-title"><Building2 size={20}/><strong>Your invitation</strong><span>Location Admin</span></div><dl><div><dt>Food court</dt><dd>{data.locationName}</dd></div><div><dt>{link.activation?"Business":"Invited contact"}</dt><dd>{link.activation?data.legalName:data.contact_name}</dd></div><div><dt>WhatsApp</dt><dd>{data.phone}</dd></div>{!link.activation&&<div className="bb-onboard-wide"><dt>Email</dt><dd>{data.email}</dd></div>}</dl></div>
 <div className="bb-onboard-note"><ShieldCheck size={20}/><span>Once approved and activated, use Operator Login to manage orders, menus and operations for your assigned food court.</span></div>
 </>}
 {step===1&&(link.activation?<><div className="bb-onboard-invite"><div className="bb-onboard-invite-title"><ClipboardCheck size={20}/><strong>Approved commercial terms</strong></div><dl><div><dt>App commission</dt><dd>{data.platformCommission}%</dd></div><div><dt>Space commission</dt><dd>{data.spaceCommission}%</dd></div><div><dt>Settlement cycle</dt><dd>{data.settlementCycle}</dd></div><div><dt>Agreement reference</dt><dd>{data.agreementReference}</dd></div></dl></div>{data.agreementRequired&&<><Button type="button" variant="outline" onClick={downloadAgreement}>Download executed agreement (PDF)</Button><details className="bb-onboard-invite"><summary>Read terms and conditions</summary><p className="whitespace-pre-wrap break-words text-sm">{data.terms}</p></details><p className="text-xs">Document reference: {data.agreementReference}. This acknowledgement is not a substitute for contract signatures.</p></>}<label className="bb-onboard-consent"><input type="checkbox" disabled={data.agreementRequired&&!downloaded} checked={accepted} onChange={e=>setAccepted(e.target.checked)} required/><span>I have reviewed the agreement and accept the applicable terms and conditions.</span></label></>:<>
 {data.review_note&&<div className="bb-onboard-alert"><strong>Changes requested</strong><p>{data.review_note}</p></div>}
 <h2 className="bb-onboard-section-label">Business profile</h2>
 <div className="bb-onboard-fields">
 <label>Legal business name <span>*</span><Input required maxLength={200} value={form.legalName} onChange={e=>change("legalName",e.target.value)} placeholder="Registered business name"/></label>
 <label>Trade name <small>Optional</small><Input maxLength={200} value={form.tradeName} onChange={e=>change("tradeName",e.target.value)} placeholder="Trading name"/></label>
 <label className="bb-onboard-wide">Business type <span>*</span><select required value={form.businessType} onChange={e=>change("businessType",e.target.value)}><option value="">Select business type</option>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className="bb-onboard-wide">Registered business address <span>*</span><textarea required maxLength={1000} rows={3} value={form.businessAddress} onChange={e=>change("businessAddress",e.target.value)} placeholder="Enter your complete registered address"/></label>
 </div><h2 className="bb-onboard-section-label">Registration & compliance</h2>
 <div className="bb-onboard-fields"><label>GSTIN <small>Optional</small><Input maxLength={15} value={form.gstin} onChange={e=>change("gstin",e.target.value.toUpperCase())} placeholder="If registered"/></label><label>FSSAI number <small>Optional</small><Input inputMode="numeric" maxLength={14} value={form.fssai} onChange={e=>change("fssai",e.target.value)} placeholder="If available"/></label></div>
 <div className="bb-onboard-note"><ShieldCheck size={18}/><span>Applicable documents will be verified separately. Never share your PIN, OTP or internet banking password.</span></div>
 </>)}
 {!link.activation&&step===2&&<>
 <div className="bb-onboard-fields">
 <label className="bb-onboard-wide">Account holder name <span>*</span><Input required maxLength={160} value={form.accountHolder} onChange={e=>change("accountHolder",e.target.value)} placeholder="As shown in bank records"/></label>
 <label className="bb-onboard-wide">Bank name <span>*</span><Input required maxLength={160} value={form.bankName} onChange={e=>change("bankName",e.target.value)} placeholder="Name of your bank"/></label>
 <label className="bb-onboard-wide">Account number <span>*</span><Input required inputMode="numeric" pattern="[0-9]{6,34}" maxLength={34} autoComplete="off" value={form.accountNumber} onChange={e=>change("accountNumber",e.target.value.replace(/[^0-9]/g,""))}/></label>
 <label className="bb-onboard-wide">Confirm account number <span>*</span><Input required inputMode="numeric" pattern="[0-9]{6,34}" maxLength={34} autoComplete="off" value={form.confirmAccountNumber} onChange={e=>change("confirmAccountNumber",e.target.value.replace(/[^0-9]/g,""))}/></label>
 <label className="bb-onboard-wide">IFSC code <span>*</span><Input required pattern="[A-Z]{4}0[A-Z0-9]{6}" maxLength={11} value={form.ifsc} onChange={e=>change("ifsc",e.target.value.toUpperCase())} placeholder="11-character IFSC"/></label>
 </div><div className="bb-onboard-note"><ShieldCheck size={18}/><span>Bro & Bro must verify your bank details before payouts. Never enter a PIN, OTP, card number or banking password.</span></div>
 </>}
 {step===lastStep&&(link.activation?<><div className="bb-onboard-fields"><label className="bb-onboard-wide">Create password <span>*</span><Input type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)}/></label><label className="bb-onboard-wide">Confirm password <span>*</span><Input type="password" autoComplete="new-password" required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label></div><div className="bb-onboard-note"><LockKeyhole size={18}/> At least 12 characters and no more than 72 UTF-8 bytes. Never share your password.</div></>:<><div className="bb-onboard-invite"><div className="bb-onboard-invite-title"><ClipboardCheck size={20}/><strong>Business information</strong><button type="button" onClick={()=>setStep(1)}>Edit</button></div><dl>{details.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div><div className="bb-onboard-invite"><div className="bb-onboard-invite-title"><LockKeyhole size={20}/><strong>Payout account</strong><button type="button" onClick={()=>setStep(2)}>Edit</button></div><dl><div><dt>Account holder</dt><dd>{form.accountHolder}</dd></div><div><dt>Bank</dt><dd>{form.bankName}</dd></div><div><dt>Account number</dt><dd>•••• {form.accountNumber.slice(-4)}</dd></div><div><dt>IFSC</dt><dd>{form.ifsc}</dd></div></dl></div><label className="bb-onboard-consent"><input type="checkbox" required checked={form.declaration} onChange={e=>change("declaration",e.target.checked)}/><span>I confirm the information is accurate and may be reviewed by Bro & Bro for operator onboarding.</span></label></>)}
 <div className="bb-onboard-actions">{step>0&&<button type="button" className="bb-onboard-back" onClick={goBack} disabled={busy}><ArrowLeft size={17}/> Back</button>}<Button type="submit" className="bb-onboard-primary" disabled={busy||(link.activation&&step===1&&(!accepted||(data.agreementRequired&&!downloaded)))||(step===lastStep&&(link.activation?(!accepted||password.length<12||password!==repeat||new TextEncoder().encode(password).length>72):!form.declaration))}>{busy?"Submitting…":step===lastStep?(link.activation?"Activate account":"Submit application"):(step===0?"Get started":"Continue")}<ArrowRight size={18}/></Button></div>
 </form>}
 </>}
 </section></div><footer className="bb-onboard-footer">Bro &amp; Bro · Secure business onboarding</footer></div></main>;
}
