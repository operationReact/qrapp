import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getPreOrderRules, updatePreOrderRules } from "@/services/order-service";
import { Dialog, DialogContent, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import PreOrderMealPeriods from "@/components/admin/PreOrderMealPeriods";
import "@/styles/admin-preorders.css";

export default function PreOrderSettings({ locationId, open, onOpenChange }) {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["pre-orders","rules",locationId], queryFn: () => getPreOrderRules(locationId), enabled: open && !!locationId });
  const [draft,setDraft] = useState(null);
  const [tab,setTab] = useState("rules");
  const rules = draft ?? data;
  const mutation = useMutation({ mutationFn: () => updatePreOrderRules(locationId,{...rules,weekends:false}), onSuccess: async () => { await qc.invalidateQueries({queryKey:["pre-orders"]}); setDraft(null); toast.success("Booking rules saved"); }, onError:e => toast.error(e?.response?.data?.message || "Unable to save settings") });
  const set = (name,value) => setDraft({...rules,[name]:value});
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="bb-ap-dialog bb-ap-settings" showCloseButton={false}>
      <header className="bb-ap-heading"><div><DialogTitle>Booking settings</DialogTitle><p>Manage scheduling for this location</p></div><DialogClose className="bb-ap-icon" aria-label="Close settings"><XIcon size={20}/></DialogClose></header>
      <div className="bb-ap-settings-tabs" role="tablist" aria-label="Booking settings">{[["rules","Booking rules"],["windows","Pickup windows"]].map(([id,label]) => <button key={id} role="tab" aria-selected={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>
      <section hidden={tab !== "rules"} className="bb-ap-settings-body">
        {isLoading ? <p>Loading settings…</p> : isError ? <button onClick={()=>refetch()}>Unable to load settings. Retry</button> : rules && <form className="bb-ap-settings-form" onSubmit={e=>{e.preventDefault();mutation.mutate()}}>
          <label className="bb-ap-switch-row"><div><strong>Accept pre-orders</strong><small>{rules.enabled ? "New bookings enabled" : "New bookings paused"}</small></div><input type="checkbox" role="switch" checked={rules.enabled} onChange={e=>set("enabled",e.target.checked)}/></label>
          <div className="bb-ap-settings-group">
            <h3>Booking window</h3>
            <div className="bb-ap-days">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((d,i)=><span key={d} data-closed={i>4}>{d}</span>)}</div>
            <p className="bb-ap-subtle">Weekdays only · Up to 7 calendar days ahead</p>
            <div className="bb-ap-fields"><label>Advance notice (days)<input type="number" min="1" max="7" required value={rules.leadDays} onChange={e=>set("leadDays",e.target.valueAsNumber)}/></label><label>Daily cutoff (IST)<input type="time" required value={rules.cutoff} onChange={e=>set("cutoff",e.target.value)}/></label></div>
          </div>
          <div className="bb-ap-settings-group"><h3>Capacity</h3><label>Maximum orders per pickup slot<input type="number" min="1" max="300" required value={rules.capacity} onChange={e=>set("capacity",e.target.valueAsNumber)}/></label></div>
          <p className="bb-ap-subtle">Changes apply to new bookings and reschedules, not existing orders.</p>
          <div className="bb-ap-settings-save">{draft && <button type="button" onClick={()=>setDraft(null)} disabled={mutation.isPending}>Discard</button>}<button className="bb-ap-primary" type="submit" disabled={!draft || mutation.isPending}>{mutation.isPending?"Saving…":"Save rules"}</button></div>
        </form>}
      </section>
      <section hidden={tab !== "windows"} className="bb-ap-settings-body"><PreOrderMealPeriods locationId={locationId} enabled={open}/></section>
    </DialogContent>
  </Dialog>;
}
