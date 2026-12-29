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
const base="/api/admin/agreements/mine",online="/api/admin/my-operator-agreement";
const CYCLE={DAILY:"Every day",WEEKLY:"Every week",MONTHLY:"Every month"};
const day=value=>new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Kolkata"}).format(new Date(value));
function Page(){const {activeLocationId}=useLocation();const {user}=useAuth();return activeLocationId==null?<p className="p-4">Select your food court.</p>:<Workspace key={activeLocationId} locationId={activeLocationId} userId={user?.id??user?.info?.id}/>;}
function Workspace({locationId,userId}){
 const [error,setError]=useState("");
 const signed=useQuery({queryKey:["my-operator-agreement",userId,locationId],queryFn:async()=> (await apiClient.get(online,{params:{locationId}})).data});
 const rows=useQuery({queryKey:["my-agreements",userId,locationId],queryFn:async()=> (await apiClient.get(base,{params:{locationId}})).data});
 async function download(id,from=base,name="BB-AGR-"+id+"-executed.pdf"){setError("");try{const r=await apiClient.get(from+"/"+id+"/pdf",{params:{locationId},responseType:"blob"});const url=URL.createObjectURL(r.data);const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}catch{setError("Unable to download this agreement.");}}
 return <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6" data-testid="my-agreements"><header><h1 className="text-xl font-bold">My Agreements</h1><p className="text-sm text-stone-500">The agreements for your food court.</p></header>{error&&<p role="alert">{error}</p>}{(signed.data||[]).map(g=><article key={g.id} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm"><div><h2 className="text-lg font-semibold">Operator agreement</h2><p className="text-sm text-stone-500">{g.locationName}, signed by {g.signerName} on {day(g.signedAt)}</p></div><dl className="grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-stone-500">You receive</dt><dd className="font-medium">Making cost plus the profit you expect. We aim for this on every item.</dd></div><div><dt className="text-stone-500">Paid to your bank</dt><dd className="font-medium">{CYCLE[g.settlementCycle]||"As agreed"}</dd></div><div><dt className="text-stone-500">Bro &amp; Bro decides</dt><dd className="font-medium">The menu and the selling prices</dd></div></dl><Button variant="outline" className="h-11" onClick={()=>download(g.id,online,"Bro and Bro operator agreement.pdf")}>Download agreement</Button></article>)}
 {signed.data?.length>0&&!rows.data?.length?null:signed.isPending||rows.isPending?<p role="status">Loading agreements…</p>:rows.isError||signed.isError?<p role="alert">Unable to load agreements. <Button onClick={()=>{rows.refetch();signed.refetch();}}>Retry</Button></p>:!rows.data?.length?<p className="rounded-xl border bg-white p-4 text-sm">No signed agreement here yet. Ask Bro &amp; Bro for a copy.</p>:rows.data.map(g=><article key={g.id} className="space-y-3 rounded-xl border bg-white p-4"><h2 className="font-semibold">{g.templateTitle}</h2><p className="text-sm">BB-AGR-{g.id} · Revision {g.revision} · {g.locationName}</p><dl className="grid grid-cols-2 gap-2 text-sm"><div><dt>Effective from</dt><dd>{g.effectiveFrom}</dd></div><div><dt>Effective to</dt><dd>{g.effectiveTo}</dd></div><div><dt>Platform commission</dt><dd>{g.platformCommission}%</dd></div><div><dt>Space commission</dt><dd>{g.spaceCommission}%</dd></div></dl><p className="text-xs text-stone-500">{g.acceptedAt?"Terms acknowledged":"Execution evidence recorded"}</p><Button variant="outline" onClick={()=>download(g.id)}>Download executed PDF</Button></article>)}</main>;
}
