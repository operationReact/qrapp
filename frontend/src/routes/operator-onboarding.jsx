import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import axios from "axios";
import { baseURL } from "@/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route=createFileRoute("/operator-onboarding")({component:Onboarding});
const client=axios.create({baseURL,timeout:20000});
const prefix="/api/public/operator-onboarding/";
const types=[["SOLE_PROPRIETOR","Sole proprietorship"],["PARTNERSHIP","Partnership"],["LLP","LLP"],["PRIVATE_LIMITED","Private limited company"],["OTHER","Other"]];
function Onboarding(){
 const [link]=useState(()=>{const p=new URLSearchParams(window.location.hash.slice(1));return {token:p.get("token")||"",activation:p.get("mode")==="activate"};});
 const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const [form,setForm]=useState({legalName:"",tradeName:"",businessType:"",businessAddress:"",gstin:"",fssai:"",gstRegistrationStatus:"",gstDeclaration:"",pan:"",accountHolder:"",accountNumber:"",confirmAccountNumber:"",ifsc:"",bankName:"",declaration:false});
 const [phoneVerified,setPhoneVerified]=useState(false),[otpSent,setOtpSent]=useState(false),[otpCode,setOtpCode]=useState(""),[otpBusy,setOtpBusy]=useState(false),[otpMessage,setOtpMessage]=useState("");
 const [password,setPassword]=useState(""),[repeat,setRepeat]=useState(""),[accepted,setAccepted]=useState(false);
 useEffect(()=>{
   let active=true;
   // Fragment never goes to the server or referrer; remove it from the browser address.
   if(window.location.hash)window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
   if(!/^[A-Za-z0-9_-]{43}$/.test(link.token)){setLoading(false);setError("This link is missing or invalid. Ask Bro & Bro for a new invitation.");return;}
   client.post(prefix+(link.activation?"activation":"application"),{token:link.token}).then(r=>{
     if(!active)return;setData(r.data);setPhoneVerified(r.data.phoneVerified===true);
     if(!link.activation)setForm({legalName:r.data.legal_name||r.data.invited_business||"",tradeName:r.data.trade_name||"",businessType:r.data.business_type||"",businessAddress:r.data.business_address||"",gstin:r.data.gstin||"",fssai:r.data.fssai||"",gstRegistrationStatus:r.data.gst_registration_status||"",gstDeclaration:r.data.gst_declaration||"",pan:"",accountHolder:"",accountNumber:"",confirmAccountNumber:"",ifsc:"",bankName:"",declaration:false});
   }).catch(()=>{if(active)setError("This link has expired, already been used, or was revoked. Ask the Super Admin to issue a new link.");}).finally(()=>{if(active)setLoading(false);});
   return ()=>{active=false;};
 },[link]);
 const change=(k,v)=>setForm(f=>({...f,[k]:v}));
 const handleOtp=async verify=>{
   setOtpBusy(true);setOtpMessage("");setError("");
   try{const r=await client.post(prefix+(verify?"verify-otp":"request-otp"),{token:link.token,...(verify?{code:otpCode}:{})});
     if(r.data.verified){setPhoneVerified(true);setOtpCode("");setOtpMessage("Mobile number verified.");}
     else{setOtpSent(true);setOtpMessage("Check WhatsApp for your six-digit code.");}
   }catch(ex){setOtpMessage(ex.response?.data?.message||"Unable to verify. Try again.");}finally{setOtpBusy(false);}
 };
 const submit=async e=>{
   e.preventDefault();setBusy(true);setError("");
   try{
     if(link.activation){if(password!==repeat)throw new Error("Passwords do not match.");await client.post(prefix+"activate",{token:link.token,password,accepted});setPassword("");setRepeat("");}
     else {await client.post(prefix+"submit",{...form,token:link.token});setForm(f=>({...f,pan:"",accountNumber:"",confirmAccountNumber:"",accountHolder:"",ifsc:"",bankName:""}));}
     setDone(true);
   }catch(ex){setError(ex.response?.data?.message||ex.response?.data?.detail||(!ex.response&&ex.message==="Passwords do not match."?ex.message:"Unable to complete this request. Check your information or contact the Super Admin."));}
   finally{setBusy(false);}
 };
 return <main className="min-h-[100dvh] bg-stone-100 px-4 py-8 text-stone-900 sm:py-12"><meta name="referrer" content="no-referrer"/><section className="mx-auto max-w-2xl rounded-2xl border bg-white p-5 shadow-sm sm:p-8">
 <p className="text-xs font-bold uppercase tracking-widest text-red-800">Bro &amp; Bro · Business onboarding</p><h1 className="mt-2 text-2xl font-bold">{link.activation?"Activate operator account":"Food Court Operator onboarding"}</h1>
 {loading?<p role="status" className="mt-5">Checking secure link…</p>:done?<div role="status" className="mt-6 space-y-3"><h2 className="text-xl font-semibold">{link.activation?"Your account is active":"Application submitted"}</h2><p className="text-sm">{link.activation?"Sign in with the invited WhatsApp number and your new password.":"Bro & Bro will review your application and share a separate account activation link after approval."}</p>{link.activation&&<a className="inline-block rounded-lg bg-red-800 px-4 py-3 text-white" href="/login">Continue to Operator Login</a>}</div>:<>
 {error&&<p role="alert" className="my-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
 {data&&<form className="mt-5 space-y-4" onSubmit={submit}>
 <div className="rounded-lg bg-stone-100 p-3 text-sm"><strong>{data.locationName}</strong><p className="mt-1">{link.activation?data.legalName:data.contact_name}</p><p>{data.phone}</p>{!link.activation&&<p className="break-all">{data.email}</p>}</div>
 {link.activation?<><div className="rounded-lg border p-3 text-sm"><h2 className="font-semibold">Approved commercial terms</h2><p>App commission: {data.platformCommission}%</p><p>Space commission: {data.spaceCommission}%</p><p>Settlement: {data.settlementCycle}</p><p>Agreement: {data.agreementReference}</p></div>
 <label className="block text-sm">Create password<Input type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={password} onChange={e=>setPassword(e.target.value)}/></label><label className="block text-sm">Confirm password<Input type="password" autoComplete="new-password" required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label><p className="text-xs text-stone-500">At least 12 characters; maximum 72 UTF-8 bytes. Never share your password.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} required/>I accept the approved commercial terms and have reviewed the referenced agreement.</label></>:<>
 {data.review_note&&<div className="rounded-lg border border-amber-300 p-3 text-sm"><strong>Changes requested</strong><p className="whitespace-pre-wrap">{data.review_note}</p></div>}
 <section className="space-y-2 rounded-xl border p-3"><h2 className="font-semibold">Mobile verification</h2>{phoneVerified?<p role="status" className="text-sm font-medium text-green-700">Mobile number verified</p>:<><p className="text-sm text-stone-600">Verify the invited WhatsApp number to continue.</p><Button type="button" variant="outline" disabled={otpBusy} onClick={()=>handleOtp(false)}>{otpSent?"Resend WhatsApp code":"Send WhatsApp code"}</Button>{otpSent&&<div className="flex flex-wrap gap-2"><Input aria-label="Verification code" className="max-w-40" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otpCode} onChange={e=>setOtpCode(e.target.value.replace(/[^0-9]/g,""))}/><Button type="button" disabled={otpBusy||otpCode.length!==6} onClick={()=>handleOtp(true)}>Verify</Button></div>}</>}{otpMessage&&<p role="status" className="text-xs text-stone-600">{otpMessage}</p>}</section>
 <fieldset disabled={!phoneVerified} className="space-y-4 disabled:opacity-50">
 <h2 className="font-semibold">Business profile</h2>
 <label className="block text-sm">Legal business name<Input required maxLength={200} value={form.legalName} onChange={e=>change("legalName",e.target.value)}/></label>
 <label className="block text-sm">Trade name (optional)<Input maxLength={200} value={form.tradeName} onChange={e=>change("tradeName",e.target.value)}/></label>
 <label className="block text-sm">Business type<select required className="h-11 w-full rounded-lg border px-3" value={form.businessType} onChange={e=>change("businessType",e.target.value)}><option value="">Select business type</option>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className="block text-sm">Registered business address<textarea required maxLength={1000} rows={3} className="w-full rounded-lg border p-3" value={form.businessAddress} onChange={e=>change("businessAddress",e.target.value)}/></label>
 <h2 className="font-semibold">Registration and compliance</h2>
 <label className="block text-sm">GST registration status<select required className="h-11 w-full rounded-lg border px-3" value={form.gstRegistrationStatus} onChange={e=>setForm(f=>({...f,gstRegistrationStatus:e.target.value,gstin:"",gstDeclaration:""}))}><option value="">Select status</option><option value="REGISTERED">GST registered</option><option value="UNREGISTERED">Not registered</option><option value="PENDING">Registration pending</option></select></label>
 {form.gstRegistrationStatus==="REGISTERED"?<label className="block text-sm">GSTIN<Input required maxLength={15} value={form.gstin} onChange={e=>change("gstin",e.target.value.toUpperCase())}/></label>:form.gstRegistrationStatus&&<label className="block text-sm">Reason or registration application reference<textarea required maxLength={500} rows={2} className="w-full rounded-lg border p-3" value={form.gstDeclaration} onChange={e=>change("gstDeclaration",e.target.value)}/></label>}
 <label className="block text-sm">Business PAN<Input required maxLength={10} autoComplete="off" value={form.pan} onChange={e=>change("pan",e.target.value.toUpperCase())}/></label>
 <label className="block text-sm">FSSAI licence / registration number (if available)<Input inputMode="numeric" maxLength={14} value={form.fssai} onChange={e=>change("fssai",e.target.value)}/></label>
 <p className="text-xs text-stone-500">Bro &amp; Bro will verify applicable business documents separately before approval.</p>
 <section className="space-y-3 rounded-xl border p-3"><h2 className="font-semibold">Settlement bank account</h2><p className="text-xs text-stone-600">Enter the business's receiving account. Account details are encrypted before storage and reviewed by authorized finance personnel. Never enter your PIN, card number, password or banking OTP.</p>
 <label className="block text-sm">Account holder name<Input required maxLength={200} autoComplete="off" value={form.accountHolder} onChange={e=>change("accountHolder",e.target.value)}/></label>
 <label className="block text-sm">Bank name<Input required maxLength={120} value={form.bankName} onChange={e=>change("bankName",e.target.value)}/></label>
 <label className="block text-sm">Account number<Input type="password" inputMode="numeric" required minLength={6} maxLength={18} autoComplete="off" value={form.accountNumber} onChange={e=>change("accountNumber",e.target.value.replace(/[^0-9]/g,""))}/></label>
 <label className="block text-sm">Confirm account number<Input inputMode="numeric" required maxLength={18} autoComplete="off" value={form.confirmAccountNumber} onChange={e=>change("confirmAccountNumber",e.target.value.replace(/[^0-9]/g,""))}/></label>
 {form.confirmAccountNumber&&form.confirmAccountNumber!==form.accountNumber&&<p role="alert" className="text-xs text-red-700">Account numbers do not match.</p>}
 <label className="block text-sm">IFSC code<Input required maxLength={11} autoComplete="off" value={form.ifsc} onChange={e=>change("ifsc",e.target.value.toUpperCase())}/></label>
 </section>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={form.declaration} onChange={e=>change("declaration",e.target.checked)}/>I confirm the information is accurate and may be reviewed by Bro &amp; Bro for operator onboarding.</label></fieldset></>}
 <Button type="submit" className="w-full" disabled={busy||(link.activation?(!accepted||password.length<12||password!==repeat):(!phoneVerified||!form.declaration||form.accountNumber!==form.confirmAccountNumber))}>{busy?"Submitting…":link.activation?"Activate account":"Submit application"}</Button>
 </form>}
 </>}
 </section></main>;
}
