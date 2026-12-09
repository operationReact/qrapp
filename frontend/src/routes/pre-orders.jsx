import { createFileRoute, Link } from "@tanstack/react-router";
import CustomerPreOrderDialog from "@/components/CustomerPreOrderDialog";
import { useLocation } from "@/context/LocationContext";
export const Route=createFileRoute("/pre-orders")({component:PreOrders});
function PreOrders(){
 const {activeLocationId,isLoading}=useLocation();
 if(isLoading)return <main className="p-6" role="status">Loading food court…</main>;
 if(!activeLocationId)return <main className="p-6"><h1 className="text-xl font-bold">Choose your food court</h1><p className="my-3">Pre-order menus are specific to each location.</p><Link to="/" className="text-primary underline">Choose food court</Link></main>;
 return <CustomerPreOrderDialog key={activeLocationId} asPage open/>;
}
