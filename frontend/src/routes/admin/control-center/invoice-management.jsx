import { createFileRoute, useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Building2, ChevronRight, Eye, FileCheck, ImagePlus, ListChecks, Palette, PenLine, QrCode, ReceiptText, Save, Upload } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { ControlCenterShell } from "@/components/admin/ControlCenter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ROLE } from "@/lib/roles";
import { getInvoiceAssetPreview, getInvoiceConfiguration, saveInvoiceConfiguration, uploadInvoiceAsset } from "@/services/invoice-configuration-service";

export const Route = createFileRoute("/admin/control-center/invoice-management")({
  component: () => <RoleGuard roles={ROLE.SUPER_ADMIN}><InvoiceManagement /></RoleGuard>,
});

const defaults = {
  invoicePrefix: "BB",
  invoiceNumberFormat: "BB/{FY}/{SEQ}",
  invoiceTitle: "",
  businessName: "",
  signatureType: "TEXT",
  signatureEnabled: false,
  showGstin: true,
  showFssai: true,
  showPan: true,
  showCustomerAddress: true,
  showPaymentQr: true,
  showHsnSac: true,
  showSignature: true,
  showOrderId: true,
  primaryColor: "#171717",
  accentColor: "#B8893C",
  templateCode: "BRO_AND_BRO_MODERN",
  footerText: "",
};

const sections = [
  { key:"business", title:"Business Details", subtitle:"Seller identity, contact and address", Icon:Building2 },
  { key:"tax", title:"Tax & Compliance", subtitle:"GSTIN, PAN, FSSAI and state code", Icon:FileCheck },
  { key:"numbering", title:"Invoice Settings", subtitle:"Title, prefix and numbering", Icon:ReceiptText },
  { key:"branding", title:"Branding", subtitle:"Document colors and company logo", Icon:Palette },
  { key:"payment", title:"Payment Details", subtitle:"Payment QR", Icon:QrCode },
  { key:"signature", title:"Signature", subtitle:"Authorised signatory", Icon:PenLine },
  { key:"display", title:"Display Options", subtitle:"Visible fields and footer", Icon:ListChecks },
];
const normalize = data => ({ ...defaults, ...data });
const displayOptions = [
  ["showGstin","GSTIN"], ["showFssai","FSSAI"], ["showPan","PAN"],
  ["showHsnSac","HSN/SAC"], ["showCustomerAddress","Customer address"],
  ["showPaymentQr","Payment QR"], ["showOrderId","Order ID"],
];
const fields = {
  business: [["businessName","Business name",true],["tradeName","Trade name"],["phone","Phone"],["email","Email"],["website","Website"],["registeredAddress","Registered address"],["city","City"],["state","State"],["pincode","Pincode"]],
  tax: [["gstin","GSTIN"],["fssaiLicense","FSSAI license"],["pan","PAN"],["stateCode","State code"]],
  numbering: [["invoiceTitle","Invoice title",true],["invoicePrefix","Invoice prefix",true],["invoiceNumberFormat","Number format",true]],
};
function sampleNumber(form) {
  const date = new Date();
  const year = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear()-1;
  const fy = String(year%100).padStart(2,"0")+"-"+String((year+1)%100).padStart(2,"0");
  return (form.invoiceNumberFormat || defaults.invoiceNumberFormat)
    .replaceAll("{FY}",fy).replaceAll("{SEQ}","000001").replaceAll("{PREFIX}",form.invoicePrefix || "BB");
}
function Field({label,wide=false,required=false,...props}) {
  return <label className={`bb-invoice-field ${wide?"bb-invoice-wide":""}`}><span>{label}{required && <span className="bb-invoice-required"> *</span>}</span><Input required={required} {...props}/></label>;
}
function Toggle({label,checked,onChange}) {
  return <label className="bb-invoice-toggle"><span>{label}</span><Switch aria-label={label} checked={Boolean(checked)} onCheckedChange={onChange}/></label>;
}
function useAssetPreview(type,value) {
  const [preview,setPreview] = useState("");
  useEffect(() => {
    setPreview("");
    if (!value) return;
    let active=true, objectUrl="";
    getInvoiceAssetPreview(type).then(url=>{objectUrl=url; if(active)setPreview(url); else URL.revokeObjectURL(url);}).catch(()=>{if(active)setPreview("");});
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[type,value]);
  return preview;
}
function AssetUpload({label,type,value,onUpload,busy}) {
  const preview=useAssetPreview(type,value);
  return <div className="bb-invoice-asset">
    <div className="bb-invoice-asset-preview">{preview?<img src={preview} alt={label+" preview"}/>:<ImagePlus size={23} aria-hidden="true"/>}</div>
    <div className="bb-invoice-asset-info"><strong>{label}</strong><p>{value?(preview?"Image saved":"Saved image · preview unavailable"):"PNG, JPG or WEBP"}</p>
      <label className="bb-invoice-upload"><Upload size={14}/>{busy?"Uploading…":value?"Replace":"Upload"}<input type="file" aria-label={"Upload "+label} accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)onUpload(file);}}/></label>
    </div>
  </div>;
}
function InvoicePreview({form}) {
  const logo=useAssetPreview("logo",form.logoAssetUrl);
  const qr=useAssetPreview("payment-qr",form.showPaymentQr&&form.paymentQrAssetUrl);
  const signature=useAssetPreview("signature",form.signatureEnabled&&form.showSignature&&form.signatureType==="UPLOADED"&&form.signatureAssetUrl);
  return <div className="bb-invoice-preview" style={{"--invoice-primary":form.primaryColor||defaults.primaryColor,"--invoice-accent":form.accentColor||defaults.accentColor}}>
    <div className="bb-invoice-preview-brand">{logo&&<img src={logo} alt="Company logo"/>}<div><strong>{form.tradeName||form.businessName||"Business name"}</strong><p>{form.businessName&&form.tradeName?form.businessName:""}</p><p>{[form.registeredAddress,form.city,form.state,form.pincode].filter(Boolean).join(", ")}</p></div></div>
    <h3>{form.invoiceTitle||"TAX INVOICE"}</h3><p>Sample number: {sampleNumber(form)}</p>
    {form.showGstin&&form.gstin&&<p>GSTIN: {form.gstin}</p>}{form.showFssai&&form.fssaiLicense&&<p>FSSAI: {form.fssaiLicense}</p>}{form.showPan&&form.pan&&<p>PAN: {form.pan}</p>}
    {form.showOrderId&&<p>Order: SAMPLE-001</p>}{form.showCustomerAddress&&<p>Bill to: Sample customer address</p>}
    <table><thead><tr><th>Item</th>{form.showHsnSac&&<th>HSN/SAC</th>}<th>Qty</th><th>Amount</th></tr></thead><tbody><tr><td>Sample meal</td>{form.showHsnSac&&<td>—</td>}<td>1</td><td>₹100.00</td></tr></tbody></table>
    <p className="bb-invoice-total">Illustrative total: ₹100.00</p>
    {qr&&<img className="bb-invoice-preview-qr" src={qr} alt="Configured payment QR — do not pay from preview"/>}
    {form.signatureEnabled&&form.showSignature&&<div className="bb-invoice-sign-preview">{signature?<img src={signature} alt="Signature"/>:form.signatureType==="TEXT"?<em>{form.signatoryName||"Signatory name"}</em>:null}<p>{form.signatoryDesignation||"Authorised Signatory"}</p></div>}
    {form.footerText&&<p>{form.footerText}</p>}
    <p className="bb-invoice-preview-note">Layout preview only. Not an issued invoice or an exact PDF rendering.</p>
  </div>;
}
function InvoiceManagement() {
  const [form,setForm]=useState(defaults);
  const [saved,setSaved]=useState(null);
  const [section,setSection]=useState(null);
  const client=useQueryClient();
  const query=useQuery({queryKey:["invoice-configuration","global"],queryFn:getInvoiceConfiguration,refetchOnWindowFocus:false});
  const dirty=saved!==null&&JSON.stringify(form)!==JSON.stringify(saved);
  useEffect(()=>{if(query.data&&!dirty){const next=normalize(query.data);setSaved(next);setForm(next);}},[query.data]);
  const update=(key,value)=>setForm(current=>({...current,[key]:value}));
  const save=useMutation({mutationFn:()=>saveInvoiceConfiguration(form),onSuccess:data=>{const next=normalize(data);setSaved(next);setForm(next);client.setQueryData(["invoice-configuration","global"],data);toast.success("Invoice configuration saved");},onError:error=>toast.error(error.response?.data?.message||"Could not save invoice configuration")});
  const upload=useMutation({mutationFn:({type,file})=>uploadInvoiceAsset(type,file),onSuccess:(data,variables)=>{
    const assetFields={logo:["logoAssetUrl","logoAssetKey"],signature:["signatureAssetUrl","signatureAssetKey"],"payment-qr":["paymentQrAssetUrl","paymentQrAssetKey"]}[variables.type];
    const merge=current=>({...current,...Object.fromEntries([...assetFields,"id","createdAt","updatedAt","createdBy","updatedBy"].filter(key=>data[key]!==undefined).map(key=>[key,data[key]]))});
    setForm(merge);setSaved(current=>merge(current||defaults));toast.success("Image uploaded and saved");
  },onError:error=>toast.error(error.response?.data?.message||"Could not upload invoice asset")});
  const busy=save.isPending||upload.isPending;
  useBlocker({shouldBlockFn:()=> (dirty||busy)&&!window.confirm(busy?"An invoice update is in progress. Leave this page?":"Discard unsaved invoice changes? Uploaded images are already saved."),enableBeforeUnload:dirty||busy});
  const asset=(label,type,value)=><AssetUpload label={label} type={type} value={value} busy={busy} onUpload={file=>upload.mutate({type,file})}/>;
  const signatureOn=Boolean(form.signatureEnabled&&form.showSignature);
  const submit=()=>{
    if(!form.businessName?.trim()){setSection("business");toast.error("Business name is required");return;}
    if(!form.invoiceTitle?.trim()||!form.invoicePrefix?.trim()||!form.invoiceNumberFormat?.trim()){setSection("numbering");toast.error("Complete the invoice title, prefix and number format");return;}
    if(signatureOn&&form.signatureType==="TEXT"&&!form.signatoryName?.trim()){setSection("signature");toast.error("Enter a signatory name");return;}
    if(signatureOn&&form.signatureType==="UPLOADED"&&!form.signatureAssetKey){setSection("signature");toast.error("Upload a signature image");return;}
    save.mutate();
  };
  const active=sections.find(item=>item.key===section);
  return <ControlCenterShell title="Invoice Management" showLocationContext={false}>
    <div className="bb-invoice-hub">
      <div className="bb-invoice-scope"><span>Global configuration · all locations</span>{dirty&&<strong role="status">Unsaved changes</strong>}</div>
      {query.isLoading||!saved&&!query.isError?<p className="bb-invoice-notice">Loading configuration…</p>:query.isError&&!saved?<div role="alert" className="bb-invoice-notice">Unable to load configuration. <Button variant="outline" onClick={()=>query.refetch()}>Retry</Button></div>:<>
        {!section?<div className="bb-invoice-directory">{sections.map(({key,title,subtitle,Icon})=><button type="button" key={key} onClick={()=>setSection(key)} className="bb-invoice-section-link"><span className="bb-invoice-icon"><Icon size={19}/></span><span className="bb-invoice-section-copy"><strong>{title}</strong><small>{subtitle}</small></span><ChevronRight size={17} aria-hidden="true"/></button>)}</div>:<>
          <button type="button" className="bb-invoice-back" onClick={()=>setSection(null)}><ArrowLeft size={16}/> All settings</button>
          <section className="bb-invoice-panel" aria-label={active?.title||"Invoice preview"}><h3>{active?.title||"Invoice preview"}</h3>
            {fields[section]&&<div className="bb-invoice-grid">{fields[section].map(([key,label,required])=><Field key={key} label={label} required={required} wide={["businessName","tradeName","registeredAddress","email","website","invoiceTitle","invoiceNumberFormat"].includes(key)} type={key==="email"?"email":key==="phone"?"tel":"text"} inputMode={key==="pincode"?"numeric":undefined} maxLength={({invoiceTitle:80,invoicePrefix:30,invoiceNumberFormat:60})[key]} value={form[key]||""} onChange={e=>update(key,e.target.value)}/>)}</div>}
            {section==="numbering"&&<div className="bb-invoice-notice">Example: <strong>{sampleNumber(form)}</strong><p>Use {"{PREFIX}"}, {"{FY}"} and {"{SEQ}"}. Example only; no invoice number is reserved.</p></div>}
            {section==="branding"&&<><div className="bb-invoice-grid">{[["primaryColor","Primary color"],["accentColor","Accent color"]].map(([key,label])=><Field key={key} type="color" label={label} value={form[key]||defaults[key]} onChange={e=>update(key,e.target.value)}/>)}</div>{asset("Company logo","logo",form.logoAssetUrl)}<p className="bb-invoice-note">Colors apply to invoice documents, not the app. Images save immediately when uploaded.</p></>}
            {section==="payment"&&<>{asset("Payment QR","payment-qr",form.paymentQrAssetUrl)}<p className="bb-invoice-note">Images save immediately when uploaded. QR visibility is controlled in Display Options.</p></>}
            {section==="signature"&&<><Toggle label="Show signature on invoice" checked={signatureOn} onChange={value=>setForm(current=>({...current,signatureEnabled:value,showSignature:value}))}/>{signatureOn&&<><div className="bb-invoice-segment">{[["TEXT","Typed signature"],["UPLOADED","Image signature"]].map(([type,label])=><button type="button" key={type} aria-pressed={form.signatureType===type} onClick={()=>update("signatureType",type)}>{label}</button>)}</div><div className="bb-invoice-grid"><Field label="Signatory name" wide value={form.signatoryName||""} onChange={e=>update("signatoryName",e.target.value)}/><Field label="Designation" wide value={form.signatoryDesignation||""} onChange={e=>update("signatoryDesignation",e.target.value)}/></div>{form.signatureType==="UPLOADED"&&asset("Signature image","signature",form.signatureAssetUrl)}<p className="bb-invoice-note">Uploaded signature images save immediately.</p></>}</>}
            {section==="display"&&<><div className="bb-invoice-switch-list">{displayOptions.map(([key,label])=><Toggle key={key} label={label} checked={form[key]} onChange={value=>update(key,value)}/>)}</div><p className="bb-invoice-note">Keep fields required for your applicable invoice and tax rules enabled. Signature visibility is managed in Signature.</p><Field label="Footer text" wide value={form.footerText||""} onChange={e=>update("footerText",e.target.value)}/></>}
            {section==="preview"&&<InvoicePreview form={form}/>}
          </section>
        </>}
        <div className="bb-invoice-actions"><Button type="button" variant="outline" onClick={()=>setSection("preview")} disabled={busy}><Eye size={16}/> Preview invoice</Button><Button type="button" className="cc-primary-action" onClick={submit} disabled={busy||!dirty}><Save size={16}/>{save.isPending?"Saving…":"Save changes"}</Button></div>
      </>}
    </div>
  </ControlCenterShell>;
}
