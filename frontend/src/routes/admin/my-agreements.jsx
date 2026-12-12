import {createFileRoute} from "@tanstack/react-router";
import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {RoleGuard} from "@/components/RoleGuard";
import {ROLE} from "@/lib/roles";
import {useLocation} from "@/context/LocationContext";
import {useAuth} from "@/context/AuthContext";
import {apiClient} from "@/services";
import {Button} from "@/components/ui/button";
export const Route=createFileRoute("/admin/my-agreements")({component:()=> <RoleGuard roles={[ROLE.ADMIN]}><Page/></RoleGuard>});
const base="/api/admin/agreements/mine";
function Page(){const {activeLocationId}=useLocation();const {user}=useAuth();return activeLocationId==null?<p className="p-4">Select your food court.</p>:<Workspace key={activeLocationId} locationId={activeLocationId} userId={user?.id??user?.info?.id}/>;}
function Workspace({locationId,userId}){
 const [error,setError]=useState("");
 const rows=useQuery({queryKey:["my-agreements",userId,locationId],queryFn:async()=> (await apiClient.get(base,{params:{locationId}})).data});
 async function download(id){setError("");try{const r=await apiClient.get(base+"/"+id+"/pdf",{params:{locationId},responseType:"blob"});const url=URL.createObjectURL(r.data);const a=document.createElement("a");a.href=url;a.download="BB-AGR-"+id+"-executed.pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}catch{setError("Unable to download this agreement.");}}
 return <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6" data-testid="my-agreements"><header><h1 className="text-xl font-bold">My Agreements</h1><p className="text-sm text-stone-500">Executed documents for your assigned food court.</p></header>{error&&<p role="alert">{error}</p>}{rows.isPending?<p role="status">Loading agreements…</p>:rows.isError?<p role="alert">Unable to load agreements. <Button onClick={()=>rows.refetch()}>Retry</Button></p>:!rows.data?.length?<p className="rounded-xl border bg-white p-4 text-sm">No executed agreement is available in this register. Contact Bro &amp; Bro about legacy agreements.</p>:rows.data.map(g=><article key={g.id} className="space-y-3 rounded-xl border bg-white p-4"><h2 className="font-semibold">{g.templateTitle}</h2><p className="text-sm">BB-AGR-{g.id} · Revision {g.revision} · {g.locationName}</p><dl className="grid grid-cols-2 gap-2 text-sm"><div><dt>Effective from</dt><dd>{g.effectiveFrom}</dd></div><div><dt>Effective to</dt><dd>{g.effectiveTo}</dd></div><div><dt>Platform commission</dt><dd>{g.platformCommission}%</dd></div><div><dt>Space commission</dt><dd>{g.spaceCommission}%</dd></div></dl><p className="text-xs text-stone-500">{g.acceptedAt?"Terms acknowledged":"Execution evidence recorded"}</p><Button variant="outline" onClick={()=>download(g.id)}>Download executed PDF</Button></article>)}</main>;
}
