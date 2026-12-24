import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Navbar from "@/components/shared/Navbar";
import { myOrdersOptions } from "@/query/options/orders";
import OrderCard, { OrderCardSkeleton } from "@/components/orders/OrderCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { ArrowLeftIcon, ArchiveIcon, ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { getStatusFilterLabel, normalizeOrderStatus } from "@/components/orders/orderPresentation";
import "@/styles/orders-filter-chips.css";

export const Route = createFileRoute("/orders")({ component: OrdersPage });
const activeStatuses = ["PRE_ORDERED", "ORDER_PLACED", "PREPARING", "READY"];
const groups = [["ALL", "All"], ["ACTIVE", "Active"], ["COMPLETED", "Completed"], ["CANCELLED", "Cancelled"]];
const activeLabels = { PRE_ORDERED: "Awaiting", ORDER_PLACED: "Placed", PREPARING: "Preparing", READY: "Ready" };

function OrdersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  useEffect(() => {
    if (!user?.token) navigate({ to: "/login", state: { from: "/orders" }, replace: true });
  }, [user?.token, navigate]);
  const {data, isLoading, isFetching, isError, refetch} = useQuery({
    ...myOrdersOptions, enabled: !!user?.token, refetchInterval: 15000,
  });
  const [group, setGroup] = useState("ALL");
  const [activeStatus, setActiveStatus] = useState("ALL");
  const orders = useMemo(() => (Array.isArray(data) ? data.filter(Boolean) : []).sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)), [data]);
  const counts = useMemo(() => {
    const result = {ALL: orders.length, ACTIVE: 0};
    for (const order of orders) {
      const status = normalizeOrderStatus(order.status);
      result[status] = (result[status] || 0) + 1;
      if (activeStatuses.includes(status)) result.ACTIVE++;
    }
    return result;
  }, [orders]);
  const filtered = orders.filter(order => {
    const status = normalizeOrderStatus(order.status);
    return group==="ALL" || (group==="ACTIVE" ? activeStatuses.includes(status) && (activeStatus==="ALL" || activeStatus===status) : status===group);
  });
  return <div className="page-shell bb-orders-shell">
    <Navbar />
    <main className="bb-orders-page" data-testid="customer-orders">
      <div className="bb-orders-heading">
        <BackLink to="/profile" search={{view:"account"}} className="bb-orders-back" aria-label="Back to account"><ArrowLeftIcon size={20}/></BackLink>
        <div><h1>Your orders</h1><p>{isLoading ? "Loading orders…" : `${orders.length} ${orders.length===1?"order":"orders"}`}</p></div>
        <button className="bb-orders-back" aria-label="Refresh orders" disabled={isFetching} onClick={()=>refetch()}><ArrowsClockwiseIcon size={19}/></button>
      </div>
      {isLoading ? <div className="bb-orders-grid">{[1,2,3].map(i=><OrderCardSkeleton key={i}/>)}</div> :
        isError && !orders.length ? <div className="bb-orders-empty" role="alert"><strong>Unable to load your orders</strong><Button onClick={()=>refetch()}>Try again</Button></div> :
        <>
          <div className="bb-orders-filters" role="group" aria-label="Filter orders">
            {groups.map(([key,label])=><button type="button" key={key} aria-pressed={group===key} onClick={()=>{setGroup(key);setActiveStatus("ALL")}}>{label}<span>{counts[key]||0}</span></button>)}
          </div>
          {group==="ACTIVE"&&<div className="bb-orders-subfilters" role="group" aria-label="Active order status">
            {["ALL",...activeStatuses].map(key=><button type="button" key={key} aria-label={key==="ALL"?"All active":getStatusFilterLabel(key)} aria-pressed={activeStatus===key} onClick={()=>setActiveStatus(key)}>{key==="ALL"?"All active":activeLabels[key]} <span>{counts[key==="ALL"?"ACTIVE":key]||0}</span></button>)}
          </div>}
          {isError&&<p role="alert" className="bb-orders-note">Couldn't refresh orders. Showing last loaded results.</p>}
          {filtered.length ? <div className="bb-orders-grid">{filtered.map(order=><OrderCard key={order.id} order={order}/>)}</div> :
            <div className="bb-orders-empty"><ArchiveIcon size={30} weight="duotone"/><strong>{group==="ALL"?"No orders yet":`No ${group.toLowerCase()} orders`}</strong><p>{group==="ALL"?"Your orders will appear here.":"Try another status filter."}</p>{group==="ALL"?<Link to="/" className="bb-orders-browse">Browse menu</Link>:<button onClick={()=>{setGroup("ALL");setActiveStatus("ALL")}}>View all orders</button>}</div>}
        </>}
    </main>
  </div>;
}
