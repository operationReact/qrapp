import { useState } from "react";
import PropTypes from "prop-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/services";
import { inviteError } from "@/lib/operatorAdmin";

const onboardingBase = "/api/admin/operator-onboarding", message = error => inviteError(error, "Unable to save. Refresh and try again.");

export function BankDetailsReveal({id}){
 const [details,setDetails]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const reveal=async()=>{setBusy(true);setError("");try{const r=await apiClient.get(onboardingBase+"/"+id+"/bank");setDetails(r.data);}catch(e){setError(message(e));}finally{setBusy(false);}};
 return <div className="mt-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>details?setDetails(null):reveal()}>{details?"Hide account number":"Reveal bank details"}</Button>{details&&<p className="mt-2 break-all">Account number: {details.accountNumber}</p>}{error&&<p role="alert">{error}</p>}</div>;
}
export function OperatorBankReview({application,onChange}){
 const emptyBank={accountHolder:"",bankName:"",accountNumber:"",confirmAccountNumber:"",ifsc:""};
 const [form,setForm]=useState(emptyBank),[editing,setEditing]=useState(false),[reference,setReference]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const basePath=onboardingBase+"/"+application.id+"/bank";
 const submit=async(e)=>{e.preventDefault();setError("");if(form.accountNumber!==form.confirmAccountNumber){setError("Account numbers do not match.");return;}setBusy(true);try{await apiClient.post(basePath,form);setForm(emptyBank);setEditing(false);await onChange();}catch(e){setError(message(e));}finally{setBusy(false);}};
 const verify=async()=>{if(!reference.trim()||!window.confirm("Confirm you independently verified the bank account and account holder against reliable bank evidence?"))return;setBusy(true);setError("");try{await apiClient.post(basePath+"/verify",{reference});setReference("");await onChange();}catch(e){setError(message(e));}finally{setBusy(false);}};
 return <section className="rounded-lg border p-3 space-y-2 text-sm"><h3 className="font-semibold">Payout bank account</h3>{application.bankLast4?<><p>{application.accountHolder} · {application.bankName} · •••• {application.bankLast4} · {application.ifsc}</p><p>{application.bankVerifiedAt?"Verified":"Not verified — payout blocked"}</p><BankDetailsReveal key={application.bankLast4+"-"+application.ifsc} id={application.id}/></>:<p>Bank details missing.</p>}
 <Button type="button" variant="outline" onClick={()=>{setEditing(!editing);setForm(emptyBank);}}>{editing?"Cancel editing":application.bankLast4?"Replace bank details":"Add bank details"}</Button>
 {editing&&<form className="grid gap-2" onSubmit={submit}>{[["accountHolder","Account holder name"],["bankName","Bank name"],["accountNumber","Account number"],["confirmAccountNumber","Confirm account number"],["ifsc","IFSC"]].map(([k,label])=><label key={k}>{label}<Input required maxLength={k==="ifsc"?11:k.includes("umber")?34:160} value={form[k]} onChange={e=>setForm(f=>({...f,[k]:k==="ifsc"?e.target.value.toUpperCase():e.target.value}))}/></label>)}<Button type="submit" disabled={busy}>Save unverified bank details</Button></form>}
 {application.bankLast4&&!application.bankVerifiedAt&&!editing&&<><label className="block">Bank verification evidence reference<Input value={reference} maxLength={200} onChange={e=>setReference(e.target.value)}/></label><Button type="button" disabled={busy||!reference.trim()} onClick={verify}>Verify bank account</Button><p className="text-xs text-stone-500">Manual verification only. Check account ownership and bank evidence before confirming.</p></>}
 {error&&<p role="alert" className="text-red-700">{error}</p>}</section>;
}
BankDetailsReveal.propTypes = { id: PropTypes.number.isRequired };
OperatorBankReview.propTypes = { application: PropTypes.object.isRequired, onChange: PropTypes.func.isRequired };
