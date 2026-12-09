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
