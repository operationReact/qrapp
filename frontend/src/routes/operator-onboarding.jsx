import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import axios from "axios";
import { baseURL } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle, ShieldCheck, Building2, Smartphone, ArrowLeft, ArrowRight, ClipboardCheck, FileCheck2 } from "lucide-react";

export const Route=createFileRoute("/operator-onboarding")({component:Onboarding});
const client=axios.create({baseURL,timeout:20000});
const prefix="/api/public/operator-onboarding/";
const types=[["SOLE_PROPRIETOR","Sole proprietorship"],["PARTNERSHIP","Partnership"],["LLP","LLP"],["PRIVATE_LIMITED","Private limited company"],["OTHER","Other"]];
function Onboarding(){
 const [link]=useState(()=>{const p=new URLSearchParams(window.location.hash.slice(1));return {token:p.get("token")||"",activation:p.get("mode")==="activate"};});
 const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const [form,setForm]=useState({legalName:"",tradeName:"",businessType:"",businessAddress:"",gstin:"",fssai:"",gstRegistrationStatus:"",declaration:false});
 const [step,setStep]=useState(0),[verified,setVerified]=useState(false),[otp,setOtp]=useState(""),[sent,setSent]=useState(false),[otpBusy,setOtpBusy]=useState(false),[otpNotice,setOtpNotice]=useState("");
 const [password,setPassword]=useState(""),[repeat,setRepeat]=useState(""),[accepted,setAccepted]=useState(false);
 useEffect(()=>{
   let active=true;
   // Fragment never goes to the server or referrer; remove it from the browser address.
   if(window.location.hash)window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
   if(!/^[A-Za-z0-9_-]{43}$/.test(link.token)){setLoading(false);setError("This link is missing or invalid. Ask Bro & Bro for a new invitation.");return;}
   client.post(prefix+(link.activation?"activation":"application"),{token:link.token}).then(r=>{
     if(!active)return;setData(r.data);
     if(!link.activation)setForm({legalName:r.data.legal_name||r.data.invited_business||"",tradeName:r.data.trade_name||"",businessType:r.data.business_type||"",businessAddress:r.data.business_address||"",gstin:r.data.gstin||"",fssai:r.data.fssai||"",gstRegistrationStatus:r.data.gst_registration_status||(r.data.gstin?"REGISTERED":""),declaration:false});
     setVerified(Boolean(r.data.phoneVerified));
   }).catch(()=>{if(active)setError("This link has expired, already been used, or was revoked. Ask the Super Admin to issue a new link.");}).finally(()=>{if(active)setLoading(false);});
   return ()=>{active=false;};
 },[link]);
 const change=(k,v)=>setForm(f=>({...f,[k]:v}));
 const steps=[{title:"Contact",icon:Smartphone},{title:"Business",icon:Building2},{title:"Compliance",icon:FileCheck2},{title:"Review",icon:ClipboardCheck}];
 const otpMessage=ex=>{const reason=ex.response?.data?.message||ex.response?.data?.detail||"";return ({invalid_otp:"The code is incorrect. Try again.",invalid_or_expired_otp:"The code has expired or is invalid. Request a new code.",resend_cooldown:"Please wait before requesting another code.",too_many_requests:"Too many code requests. Try again later.",too_many_verification_attempts:"Too many attempts. Request a new code."})[reason]||"Could not complete WhatsApp verification. Please try again or contact Bro & Bro.";};
 const phoneAction=async verify=>{
   setOtpBusy(true);setError("");setOtpNotice("");
   try{const r=await client.post(prefix+(verify?"verify-otp":"request-otp"),{token:link.token,...(verify?{otp}: {})});if(r.data.status==="VERIFIED"){setVerified(true);setOtp("");setOtpNotice("WhatsApp number verified.");}else{setSent(true);setOtpNotice("A verification code has been requested. Check your WhatsApp.");}}
   catch(ex){setError(otpMessage(ex));}finally{setOtpBusy(false);}
 };
 const next=e=>{
   e.preventDefault();setError("");
   if(step===0&&!verified){setError("Verify your WhatsApp number to continue.");return;}
   if(step===1&&(!form.legalName.trim()||!form.businessType||!form.businessAddress.trim())){setError("Complete the required business details.");return;}
   if(step===2&&(!form.gstRegistrationStatus||(form.gstRegistrationStatus==="REGISTERED"&&!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(form.gstin))||(form.fssai&&!/^\d{14}$/.test(form.fssai)))){setError("Check the registration status, GSTIN and FSSAI number.");return;}
   setStep(n=>Math.min(n+1,3));
 };
 const submit=async e=>{
   e.preventDefault();if(!link.activation&&step!==3)return next(e);setBusy(true);setError("");
   try{
     if(link.activation){if(password!==repeat)throw new Error("Passwords do not match.");await client.post(prefix+"activate",{token:link.token,password,accepted});setPassword("");setRepeat("");}
     else await client.post(prefix+"submit",{...form,gstin:form.gstRegistrationStatus==="REGISTERED"?form.gstin:"",token:link.token});
     setDone(true);
   }catch(ex){setError(ex.response?.data?.message||ex.response?.data?.detail||(!ex.response&&ex.message==="Passwords do not match."?ex.message:"Unable to complete this request. Check your information or contact the Super Admin."));}
   finally{setBusy(false);}
 };
 return <main className="min-h-[100dvh] bg-[#F7F5F1] px-3 py-5 text-stone-900 sm:py-10"><meta name="referrer" content="no-referrer"/>
 <section className="mx-auto max-w-xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
 <header className="border-b border-stone-100 px-5 py-5 sm:px-7"><div className="flex items-center justify-between gap-2"><span className="text-lg font-black tracking-tight text-red-800">BRO &amp; BRO</span><span className="flex items-center gap-1 text-xs text-stone-500"><ShieldCheck size={14}/> Secure invitation</span></div><p className="mt-3 text-[10px] font-semibold uppercase tracking-[.18em] text-stone-500">Operator partnerships</p><h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">{link.activation?"Activate your account":"Welcome, food court partner"}</h1><p className="mt-1 text-sm text-stone-500">{link.activation?"Review the agreement and set your password.":"Complete your business application for review."}</p></header>
 <div className="p-5 sm:p-7">
 {loading?<p role="status">Checking secure link…</p>:done?<div role="status" className="space-y-3 text-center"><CheckCircle className="mx-auto text-green-700" size={40}/><h2 className="text-xl font-semibold">{link.activation?"Your account is active":"Application submitted"}</h2><p className="text-sm text-stone-600">{link.activation?"Sign in with your invited WhatsApp number and new password.":"Bro & Bro will review your application, verify the remaining documents and share an activation link after approval."}</p>{link.activation&&<a className="inline-block rounded-lg bg-red-800 px-4 py-3 text-white" href="/login">Continue to Operator Login</a>}</div>:<>
 {data&&!link.activation&&<><div className="mb-5 flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3"><Building2 className="shrink-0 text-red-800" size={22}/><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">Assigned food court</p><p className="truncate text-sm font-semibold">{data.locationName}</p></div></div>
 <ol className="mb-6 grid grid-cols-4 gap-1" aria-label="Onboarding progress">{steps.map(({title,icon:Icon},i)=><li key={title} aria-current={i===step?"step":undefined} className="min-w-0"><div className={"mb-2 h-1 rounded-full "+(i<=step?"bg-red-800":"bg-stone-200")}/><div className={"flex items-center gap-1 text-[10px] sm:text-xs "+(i===step?"font-bold text-red-800":"text-stone-500")}>{i<step?<CheckCircle size={13}/>:<Icon size={13}/>}<span className="truncate">{title}</span></div></li>)}</ol></>}
 {error&&<p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
 {data&&<form className="space-y-4" onSubmit={submit}>
 {link.activation?<><div className="rounded-xl bg-stone-50 p-4 text-sm"><strong>{data.locationName}</strong><p>{data.legalName}</p><p>{data.phone}</p></div><div className="rounded-xl border p-3 text-sm"><h2 className="mb-2 font-semibold">Approved commercial terms</h2><p>App commission: {data.platformCommission}%</p><p>Space commission: {data.spaceCommission}%</p><p>Settlement: {data.settlementCycle}</p><p>Agreement: {data.agreementReference}</p></div>
 <label className="block text-sm">Create password<Input type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)}/></label><label className="block text-sm">Confirm password<Input type="password" autoComplete="new-password" required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label><p className="text-xs text-stone-500">At least 12 characters; maximum 72 UTF-8 bytes.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} required/>I accept the approved commercial terms and have reviewed the referenced agreement.</label></>:<>
 {data.review_note&&<div className="rounded-lg border border-amber-300 p-3 text-sm"><strong>Changes requested</strong><p className="whitespace-pre-wrap">{data.review_note}</p></div>}
 <div><p className="text-xs font-medium text-red-800">STEP {step+1} OF 4</p><h2 className="mt-1 text-lg font-semibold">{["Verify your contact","Business profile","Registration & compliance","Review your application"][step]}</h2><p className="mt-1 text-sm text-stone-500">{["Confirm your invited WhatsApp number.","Tell us about your business entity.","Provide the applicable registration details.","Check the information before submission."][step]}</p></div>
 {step===0&&<><div className="grid gap-3 rounded-xl border p-3 text-sm"><div><span className="block text-xs text-stone-500">Contact person</span><strong>{data.contact_name}</strong></div><div><span className="block text-xs text-stone-500">Email address</span><span className="break-all">{data.email}</span></div><div><span className="block text-xs text-stone-500">WhatsApp number</span><div className="flex items-center justify-between gap-2"><strong>{data.phone}</strong>{verified&&<span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle size={14}/> Verified</span>}</div></div></div>
 {!verified&&<><Button type="button" variant="outline" disabled={otpBusy} onClick={()=>phoneAction(false)}>{otpBusy?"Please wait…":sent?"Resend code":"Send WhatsApp verification code"}</Button>{sent&&<div className="flex flex-wrap gap-2"><Input aria-label="Six digit verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="max-w-[180px]" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))}/><Button type="button" disabled={otpBusy||otp.length!==6} onClick={()=>phoneAction(true)}>Verify</Button></div>}</>}{otpNotice&&<p role="status" className="text-xs text-stone-600">{otpNotice}</p>}<p className="text-xs text-stone-500">If any invited contact details are wrong, ask Bro & Bro to correct them. Never share your OTP.</p></>}
 {step===1&&<><label className="block text-sm">Legal business name<Input required maxLength={200} value={form.legalName} onChange={e=>change("legalName",e.target.value)}/></label><label className="block text-sm">Trade name <span className="text-stone-500">(optional)</span><Input maxLength={200} value={form.tradeName} onChange={e=>change("tradeName",e.target.value)}/></label>
 <label className="block text-sm">Business type<select required className="mt-1 h-11 w-full rounded-lg border bg-white px-3" value={form.businessType} onChange={e=>change("businessType",e.target.value)}><option value="">Select business type</option>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className="block text-sm">Registered business address<textarea required maxLength={1000} rows={3} className="mt-1 w-full rounded-lg border p-3" value={form.businessAddress} onChange={e=>change("businessAddress",e.target.value)}/></label></>}
 {step===2&&<><fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">GST registration status</legend>{[["REGISTERED","GST registered"],["UNREGISTERED","Not registered"],["PENDING","Registration in progress"]].map(([v,l])=><label key={v} className={"flex items-center gap-2 rounded-lg border p-3 text-sm "+(form.gstRegistrationStatus===v?"border-red-800 bg-red-50":"border-stone-200")}><input type="radio" name="gstStatus" required checked={form.gstRegistrationStatus===v} onChange={()=>setForm(f=>({...f,gstRegistrationStatus:v,gstin:v==="REGISTERED"?f.gstin:""}))}/>{l}</label>)}</fieldset>
 {form.gstRegistrationStatus==="REGISTERED"&&<label className="block text-sm">GSTIN<Input required maxLength={15} value={form.gstin} onChange={e=>change("gstin",e.target.value.toUpperCase())}/></label>}
 <label className="block text-sm">FSSAI licence / registration number <span className="text-stone-500">(if available)</span><Input inputMode="numeric" maxLength={14} value={form.fssai} onChange={e=>change("fssai",e.target.value.replace(/\D/g,""))}/></label>
 <aside className="rounded-xl bg-stone-50 p-3 text-xs text-stone-600"><strong className="mb-1 block text-sm text-stone-900">Additional verification</strong>Bro &amp; Bro will separately verify PAN, applicable food safety and business certificates, and bank account details before approval. This form does not yet collect bank information or document uploads. Do not share bank PINs, passwords or payment OTPs.</aside></>}
 {step===3&&<><dl className="divide-y rounded-xl border px-3 text-sm">{[["Contact",data.contact_name],["Phone verification",verified?"Verified":"Pending"],["Legal business name",form.legalName],["Trade name",form.tradeName||"—"],["Business type",types.find(t=>t[0]===form.businessType)?.[1]],["Address",form.businessAddress],["GST status",form.gstRegistrationStatus],["GSTIN",form.gstin||"—"],["FSSAI",form.fssai||"To be verified"]].map(([label,value])=><div key={label} className="py-2"><dt className="text-xs text-stone-500">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl><label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={form.declaration} onChange={e=>change("declaration",e.target.checked)}/>I confirm the information is accurate and may be reviewed by Bro &amp; Bro for operator onboarding.</label></>}
 </>}
 <div className="flex items-center gap-2 border-t border-stone-100 pt-4">{!link.activation&&step>0&&<Button type="button" variant="outline" onClick={()=>{setError("");setStep(n=>n-1);}}><ArrowLeft size={16}/> Back</Button>}<Button type="submit" className="flex-1 bg-red-800 hover:bg-red-900" disabled={busy||(link.activation?(!accepted||password.length<12||password!==repeat):(step===0?!verified:step===3?!form.declaration:false))}>{busy?"Submitting…":link.activation?"Activate account":step===3?"Submit application":<>Continue <ArrowRight size={16}/></>}</Button></div>
 </form>}
 </>}
 </div><footer className="border-t bg-stone-50 px-5 py-3 text-center text-xs text-stone-500">Bro &amp; Bro · Secure operator registration</footer></section></main>;
}
