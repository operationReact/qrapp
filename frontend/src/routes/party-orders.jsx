import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Navbar from "@/components/shared/Navbar";
import { useAuth } from "@/context/AuthContext";
import { myPartyOrdersOptions } from "@/query/options/party-orders";
import UserPartyOrderCard from "@/components/UserPartyOrderCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { ArrowLeftIcon, ConfettiIcon, PlusIcon } from "@phosphor-icons/react";
import "@/styles/orders-filter-chips.css";
import "@/styles/customer-party-orders.css";

export const Route = createFileRoute("/party-orders")({component: MyPartyOrdersPage});
const closed = new Set(["COMPLETED","CANCELLED","REJECTED","ESTIMATE_EXPIRED"]);
function MyPartyOrdersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  useEffect(()=>{if(!user?.token) navigate({to:"/login",state:{from:"/party-orders"},replace:true})},[user?.token,navigate]);
  const {data,isLoading,isError,refetch} = useQuery({...myPartyOrdersOptions,enabled:!!user?.token,refetchInterval:15000});
  const [filter,setFilter] = useState("All");
  const orders = (Array.isArray(data)?data.filter(Boolean):[]).sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
  const active = orders.filter(o=>!closed.has(o.status));
  const history = orders.filter(o=>closed.has(o.status));
  const filtered = filter==="Active"?active:filter==="Past"?history:orders;
  return <div className="page-shell bb-orders-shell">
    <Navbar/>
    <main className="bb-orders-page bb-party-page" data-testid="customer-party-orders">
      <div className="bb-orders-heading">
        <BackLink to="/profile" search={{view:"account"}} className="bb-orders-back" aria-label="Back to account"><ArrowLeftIcon size={20}/></BackLink>
        <div><h1>Party orders</h1><p>{isLoading?"Loading…":orders.length+" "+(orders.length===1?"booking":"bookings")}</p></div>
        <Link to="/new-party-order" className={buttonVariants({size:"sm",class:"bb-party-new"})}><PlusIcon size={16}/> New Order</Link>
      </div>
      {orders.length>1&&<div className="bb-orders-filters bb-party-filters" role="group" aria-label="Filter party orders">{[["All",orders],["Active",active],["Past",history]].map(([label,list])=><button type="button" key={label} aria-pressed={filter===label} onClick={()=>setFilter(label)}>{label}<span>{list.length}</span></button>)}</div>}
      {isError&&<div className="bb-orders-empty" role="alert"><strong>{orders.length?"Could not refresh bookings":"Unable to load bookings"}</strong><Button onClick={()=>refetch()}>Try again</Button></div>}
      {isLoading?<div className="bb-orders-grid">{[1,2].map(i=><Skeleton key={i} className="h-52 rounded-xl"/>)}</div>:filtered.length?<div className="bb-orders-grid">{filtered.map(order=><UserPartyOrderCard key={order.id} order={order}/>)}</div>:!isError&&<div className="bb-orders-empty"><ConfettiIcon size={32} weight="duotone"/><strong>{filter==="All"?"No party orders yet":"No "+filter.toLowerCase()+" bookings"}</strong>{filter==="All"?<Link to="/new-party-order" className="bb-orders-browse">Request catering</Link>:<button onClick={()=>setFilter("All")}>View all bookings</button>}</div>}
    </main>
  </div>;
}
