import BackLink from "@/components/shared/BackLink";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarCheck, Rocket, UtensilsCrossed } from "lucide-react";
import CustomerPreOrderDialog from "@/components/CustomerPreOrderDialog";
import { useLocation } from "@/context/LocationContext";
import { PREORDER_LAUNCHED } from "@/lib/preOrderFlow";
import "@/styles/pre-order-experience.css";

export const Route=createFileRoute("/pre-orders")({component:PreOrders});
function PreOrders(){
 return PREORDER_LAUNCHED ? <LivePreOrders/> : <ComingSoon/>;
}
function ComingSoon(){
 return <main className="bb-preorder-page bb-preorder-coming" data-testid="preorder-coming-soon">
   <header className="bb-preorder-heading bb-preorder-launch-heading">
     <BackLink to="/" className="bb-preorder-back">‹ Back</BackLink>
     <span className="bb-preorder-kicker">THE AHEAD-OF-TIME MENU</span>
     <div className="bb-preorder-launch-title"><span className="bb-preorder-calendar"><CalendarCheck size={21}/></span><h1>Place Pre-Order</h1><span className="bb-preorder-launch-status"><Rocket size={15} aria-hidden="true"/>Coming soon</span></div>
     <p>Special dishes made for advance orders. Get ready to plan your next working day.</p>
   </header>
   <section className="bb-preorder-launch-body">
     <div className="bb-preorder-launch-label"><strong>Exclusive menu</strong><span>Pre-order only</span></div>
     <div className="bb-preorder-launch-feature">
       <div className="bb-preorder-launch-art" aria-hidden="true">
         <div className="bb-preorder-launch-halo"/>
         <div className="bb-preorder-launch-rays"><i/><i/><i/></div>
         <img className="bb-preorder-launch-meal" src="/premium-artwork/combo-golden-meal.webp" alt="" decoding="async"/>
         <div className="bb-preorder-launch-lid"><img src="/premium-artwork/combo-golden-lid.webp" alt="" decoding="async"/><span>BRO &amp; BRO</span></div>
       </div>
       <h2>Pre-orders are coming soon</h2>
       <p>We’re preparing something special for advance orders.</p>
       <div className="bb-preorder-launch-divider" aria-hidden="true"><i/><UtensilsCrossed size={20}/><i/></div>
     </div>
   </section>
   <footer className="bb-preorder-launch-footer">
     <Link to="/" className="bb-preorder-explore">Explore menu</Link>
     <Link to="/" className="bb-preorder-got-it">Got it</Link>
   </footer>
 </main>;
}
function LivePreOrders(){
 const {activeLocationId,isLoading}=useLocation();
 if(isLoading)return <main className="p-6" role="status">Loading food court…</main>;
 if(!activeLocationId)return <main className="p-6"><h1 className="text-xl font-bold">Choose your food court</h1><p className="my-3">Pre-order menus are specific to each location.</p><Link to="/" className="text-primary underline">Choose food court</Link></main>;
 return <CustomerPreOrderDialog key={activeLocationId} asPage open/>;
}
