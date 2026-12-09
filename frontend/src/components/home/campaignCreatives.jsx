// Campaign registry: add a creative component without changing the carousel,
// animation renderer, image fallback or order dispatcher. Each component owns
// its environment, reading order, composition and typography hooks.
// The slots are real animated React elements, never text baked into an image.

export function BreakfastClockCreative({artwork,eyebrow,title,subtitle,action}){
 return <>
   <div className="bb-motion-background" aria-hidden="true">
     <div className="bb-preorder-sunrise">
       <div className="bb-preorder-clock"><span/><i/><b/></div>
       <div className="bb-preorder-horizon"/>
     </div>
   </div>
   {artwork}
   <div className="campaign-content bb-motion-copy bb-preorder-copy">
     {eyebrow("PLAN AHEAD")}{title}{subtitle}{action}
   </div>
 </>;
}
export function MenuBoardCreative({artwork,eyebrow,title,subtitle,action}){
 return <>
   <div className="bb-motion-background" aria-hidden="true">
     <div className="bb-combo-diner">
       <div className="bb-combo-menu-frame"/><div className="bb-combo-awning"/><div className="bb-combo-counter"/>
     </div>
   </div>
   <div className="campaign-content bb-motion-copy bb-combo-copy">
     {eyebrow("CHEF-CURATED")}{title}{subtitle}{action}
   </div>
   {artwork}
 </>;
}
export function CelebrationTableCreative({artwork,eyebrow,title,subtitle,action,partyEnvironment}){
 return <>
   <div className="bb-motion-background" aria-hidden="true">
     {!partyEnvironment&&<div className="bb-party-setting">
       <div className="bb-party-arch"/>
       <div className="bb-party-lights">{Array.from({length:7},(_,i)=><span key={i}/>)}</div>
       <div className="bb-party-table"/>
     </div>}
   </div>
   <div className="campaign-content bb-motion-copy bb-party-marquee">
     {eyebrow("FOR GROUPS")}{title}{subtitle}{action}
   </div>
   {artwork}
 </>;
}
const CREATIVES=Object.freeze({
 "breakfast-clock":BreakfastClockCreative,
 "menu-board":MenuBoardCreative,
 "celebration-table":CelebrationTableCreative,
});
export function resolveCreative(layout){
 return Object.hasOwn(CREATIVES,layout)?CREATIVES[layout]:BreakfastClockCreative;
}
