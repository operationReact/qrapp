// Real independently animated foreground objects, not a video or a single
// photo. All tracks stop for reduced motion, hidden slides and paused carousel.
const balloons=[["7%","15%","#e8ae58","-7deg"],["18%","5%","#d35379","8deg"],["79%","9%","#e9b96a","-9deg"],["90%","24%","#cf4271","8deg"]];
const colors=["#ffd57d","#fba9c2","#fff4df","#cdb6ff"];
export default function PartyCelebrationLayers({playing}){
 return <div className="bb-party-live" data-celebration-playing={playing} aria-hidden="true">
   <div className="bb-party-live-lights">{Array.from({length:12},(_,i)=><i key={i} style={{"--i":i}}/>)}</div>
   {balloons.map(([x,y,color,angle],i)=><div key={i} className={"bb-party-balloon"+(i===3?" bb-party-pop":"")} style={{"--x":x,"--y":y,"--balloon-color":color,"--tilt":angle,"--i":i}}><i/><b/></div>)}
   <div className="bb-party-burst">{Array.from({length:16},(_,i)=><i key={i} style={{"--angle":(i*137.508)%360+"deg","--distance":(24+i%4*9)+"px","--i":i,"--confetti":colors[i%4]}}/>)}</div>
   <div className="bb-party-curtain bb-party-curtain-left"/><div className="bb-party-curtain bb-party-curtain-right"/>
 </div>;
}

// Enhancements for the approved full banquet. The original food, curtains,
// balloons and artwork are never replaced or moved. All effects are additive.
const banquetLights=[[17,4],[24,7],[31,9],[38,7],[68,3],[92,5],[97,12]];
const banquetFoil=[[3,20,-2,0],[95,24,1,1],[8,64,1,2],[91,56,-1,3],[4,79,1,4],[96,72,-1,5]];
export function PartyBanquetDepth({playing}){
 return <div className="bb-party-depth" data-depth-playing={playing} aria-hidden="true">
   <div className="bb-banquet-reveal bb-banquet-reveal-left"/><div className="bb-banquet-reveal bb-banquet-reveal-right"/>
   <div className="bb-banquet-ribbon bb-banquet-ribbon-left"><span/><span/><span/></div>
   <div className="bb-banquet-ribbon bb-banquet-ribbon-right"><span/><span/><span/></div>
   <div className="bb-banquet-sheen"/>

   {banquetLights.map(([x,y],i)=><i className="bb-banquet-glow" key={"light"+i} style={{"--x":x+"%","--y":y+"%","--delay":(-i*.43)+"s"}}/>)}
   {[["22%","67%"],["69%","72%"]].map(([x,y],i)=><div className="bb-banquet-steam" key={"steam"+i} style={{"--x":x,"--y":y}}>
      {[0,1,2].map(j=><svg key={j} viewBox="0 0 40 56" fill="none" style={{"--delay":(-j*1.35-i*.7)+"s"}}><path d="M20 54 C 8 43, 31 36, 18 25 S 11 10, 23 2" stroke="#fff0d6" strokeWidth="2.5" strokeLinecap="round"/></svg>)}
   </div>)}
   {banquetFoil.map(([x,y,d,i])=><span className="bb-banquet-foil" key={"foil"+i} style={{"--x":x+"%","--y":y+"%","--drift":(d*12)+"px","--delay":(-i*1.1)+"s","--duration":(6+i%3*1.2)+"s"}}><i/><b/></span>)}
 </div>;
}
