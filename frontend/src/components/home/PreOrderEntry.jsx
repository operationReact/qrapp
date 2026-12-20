import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, ChevronRight } from "lucide-react";
import { preOrderItemsOptions } from "@/query/options/orders";
import { PREORDER_LAUNCHED, eligiblePreOrderItems } from "@/lib/preOrderFlow";
import "@/styles/pre-order-experience.css";
export default function PreOrderEntry({locationId}){
 const {data,isLoading,isError}=useQuery({...preOrderItemsOptions(locationId),enabled:PREORDER_LAUNCHED&&!!locationId});
 const count=eligiblePreOrderItems(data,locationId).length;
 return <Link to="/pre-orders" className="bb-preorder-entry" data-testid="preorder-entry">
   <span className="bb-preorder-entry-icon"><CalendarClock size={23}/></span>
   <span className="bb-preorder-entry-copy"><strong>Pre-order exclusives</strong><small>{!PREORDER_LAUNCHED?"Coming soon":isLoading?"Checking availability…":isError?"View availability":count?count+" special "+(count===1?"dish":"dishes")+" · Order ahead":"Schedule a future pickup"}</small></span>
   <ChevronRight size={20} aria-hidden="true"/>
 </Link>;
}
