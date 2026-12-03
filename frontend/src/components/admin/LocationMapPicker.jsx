import { useState } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const project=(lat,lon,z)=>{const n=2**z,r=clamp(lat,-85.05112878,85.05112878)*Math.PI/180;return [(lon+180)/360*n,(1-Math.asinh(Math.tan(r))/Math.PI)/2*n];};
const unproject=(x,y,z)=>{const n=2**z;return [Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI,((x/n*360+180)%360+360)%360-180];};
const valid=(lat,lon)=>String(lat??"").trim()!==""&&String(lon??"").trim()!==""&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lon))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lon))<=180;
export default function LocationMapPicker({latitude,longitude,onChange,disabled}){
  const selected=valid(latitude,longitude);
  const [center,setCenter]=useState(()=>selected?[Number(latitude),Number(longitude)]:[22.5,79]);
  const [zoom,setZoom]=useState(selected?16:5);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState("");
  const [locating,setLocating]=useState(false);
  const [cx,cy]=project(center[0],center[1],zoom);
  const n=2**zoom, left=cx-.75,top=cy-.75/1.45;
  const height=1.5/1.45;
  const tiles=[];
  for(let x=Math.floor(left);x<=Math.floor(left+1.5);x++)for(let y=Math.floor(top);y<=Math.floor(top+height);y++)if(y>=0&&y<n)tiles.push({x,y,wrapped:((x%n)+n)%n});
  const move=(dx,dy)=>{setError("");setCenter(unproject(cx+dx,clamp(cy+dy,.001,n-.001),zoom));};
  const pick=e=>{if(disabled||error)return;const r=e.currentTarget.getBoundingClientRect();const x=left+(e.clientX-r.left)/r.width*1.5,y=clamp(top+(e.clientY-r.top)/r.height*height,0,n);const [lat,lon]=unproject(x,y,zoom);onChange(lat.toFixed(7),lon.toFixed(7));};
  const [mx,my]=selected?project(Number(latitude),Number(longitude),zoom):[NaN,NaN];
  const markerX=(((mx-cx+n/2)%n+n)%n-n/2+.75)/1.5*100,markerY=(my-top)/height*100;
  const locate=()=>{if(!navigator.geolocation){setError("Device location is unavailable. Enter coordinates manually.");return;}setLocating(true);setError("");navigator.geolocation.getCurrentPosition(({coords})=>{setLocating(false);setCenter([coords.latitude,coords.longitude]);setZoom(17);onChange(coords.latitude.toFixed(7),coords.longitude.toFixed(7));},()=>{setLocating(false);setError("Location permission denied or unavailable. Select on the map or enter coordinates.");},{enableHighAccuracy:true,timeout:15000,maximumAge:0});};
  return <div className="bb-location-map">
    <p className="bb-settings-note">Select the food court entrance. Zoom in before choosing a point, or enter coordinates manually.</p>
    <div className="bb-location-map-controls"><Button type="button" variant="outline" disabled={disabled||locating} onClick={locate}>{locating?"Locating…":"Use current location"}</Button>{!loaded&&<Button type="button" variant="outline" disabled={disabled} onClick={()=>{setError("");setLoaded(true);}}>Open map</Button>}</div>
    {loaded&&<><div className="bb-location-map-controls">{[["−",()=>setZoom(z=>Math.max(3,z-1)),zoom<=3],["+",()=>setZoom(z=>Math.min(19,z+1)),zoom>=19],["←",()=>move(-.6,0)],["↑",()=>move(0,-.45)],["↓",()=>move(0,.45)],["→",()=>move(.6,0)]].map(([label,fn,limit])=><button type="button" key={label} disabled={disabled||limit} onClick={()=>{setError("");fn();}} aria-label={({ "−":"Zoom out","+":"Zoom in","←":"Pan west","↑":"Pan north","↓":"Pan south","→":"Pan east"})[label]}>{label}</button>)}<button type="button" disabled={disabled||!selected} onClick={()=>{setCenter([Number(latitude),Number(longitude)]);setZoom(16);setError("");}}>Center pin</button></div>
      <div className="bb-location-map-view" onClick={pick} aria-label="Map selection; manual coordinate fields are available below">{tiles.map(tile=><img key={zoom+"/"+tile.x+"/"+tile.y} src={"https://tile.openstreetmap.org/"+zoom+"/"+tile.wrapped+"/"+tile.y+".png"} style={{left:(tile.x-left)/1.5*100+"%",top:(tile.y-top)/height*100+"%"}} alt="" draggable={false} referrerPolicy="strict-origin-when-cross-origin" onError={()=>setError("Map tiles unavailable. Use manual coordinates or try another zoom level.")}/>)}{selected&&markerX>=0&&markerX<=100&&markerY>=0&&markerY<=100&&<MapPin className="bb-location-map-marker" size={25} style={{left:markerX+"%",top:markerY+"%"}}/>}</div>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></>}
    {error&&<p role="status" className="bb-partner-field-error">{error}</p>}
    {selected&&<p className="bb-settings-note">Selected: {Number(latitude).toFixed(6)}, {Number(longitude).toFixed(6)}</p>}
  </div>;
}
