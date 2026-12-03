import { useEffect, useRef, useState } from "react";
import { MapPin, Search, LocateFixed, Plus, Minus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/services";
import { clamp, project, unproject, validCoordinates, gpsError, addressFromResult } from "@/lib/locationMap";
export default function LocationMapPicker({latitude,longitude,onChange,onAddress,disabled}){
  const selected=validCoordinates(latitude,longitude);
  const [center,setCenter]=useState(()=>selected?[Number(latitude),Number(longitude)]:[22.5,79]);
  const [zoom,setZoom]=useState(selected?16:5);
  const [query,setQuery]=useState("");
  const [results,setResults]=useState([]);
  const [chosen,setChosen]=useState(null);
  const [searching,setSearching]=useState(false);
  const [searchError,setSearchError]=useState("");
  const [gpsMessage,setGpsMessage]=useState("");
  const [tileError,setTileError]=useState(false);
  const [locating,setLocating]=useState(false);
  const [moving,setMoving]=useState(false);
  const alive=useRef(true),request=useRef(null),pointers=useRef(new Map()),gesture=useRef(null),view=useRef(null),lastCoords=useRef([latitude,longitude]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current?.abort();};},[]);
  useEffect(()=>{
    if(lastCoords.current[0]===latitude&&lastCoords.current[1]===longitude)return;
    lastCoords.current=[latitude,longitude];setChosen(null);setGpsMessage("");
    if(validCoordinates(latitude,longitude)){setCenter([Number(latitude),Number(longitude)]);setZoom(16);setTileError(false);}
  },[latitude,longitude]);
  const [cx,cy]=project(center[0],center[1],zoom);
  const n=2**zoom, left=cx-.75, height=1.5/1.45,top=cy-height/2;
  const tiles=[];
  for(let x=Math.floor(left);x<=Math.floor(left+1.5);x++)for(let y=Math.floor(top);y<=Math.floor(top+height);y++)if(y>=0&&y<n)tiles.push({x,y,wrapped:((x%n)+n)%n});
  const select=(lat,lon,z=zoom)=>{if(!validCoordinates(lat,lon))return;const p=[Number(lat),Number(lon)];setCenter(p);setZoom(z);setTileError(false);lastCoords.current=[p[0].toFixed(7),p[1].toFixed(7)];onChange(...lastCoords.current);};
  const search=async()=>{
    const q=query.trim();if(disabled||searching||locating)return;
    if(q.length<3){setSearchError("Enter at least 3 characters.");return;}
    const controller=new AbortController();request.current=controller;setSearching(true);setSearchError("");setResults([]);setChosen(null);
    try{const response=await apiClient.get("/api/admin/location-search",{params:{q},signal:controller.signal,timeout:15000});if(!alive.current)return;
      const items=Array.isArray(response.data)?response.data.filter(item=>validCoordinates(item.lat,item.lon)):[];setResults(items);if(!items.length)setSearchError("No matching locations. Try the building name with city or PIN code.");
    }catch(e){if(alive.current&&!controller.signal.aborted)setSearchError(e.response?.status===429?"Search is temporarily rate limited. Try again shortly.":"Location search is unavailable. Try again, use GPS or enter coordinates.");}
    finally{if(alive.current)setSearching(false);}
  };
  const locate=()=>{
    if(disabled||locating||searching)return;
    if(!navigator.geolocation){setGpsMessage(gpsError());return;}
    setLocating(true);setGpsMessage("");setSearchError("");setResults([]);
    navigator.geolocation.getCurrentPosition(({coords})=>{if(!alive.current)return;setLocating(false);setChosen(null);select(coords.latitude,coords.longitude,17);setGpsMessage("Current location selected"+(Number.isFinite(coords.accuracy)?" · Accuracy ±"+Math.round(coords.accuracy)+" m":"")+". Adjust the pin if needed.");},error=>{if(!alive.current)return;setLocating(false);setGpsMessage(gpsError(error.code));},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  };
  const point=e=>({x:e.clientX,y:e.clientY});
  const metrics=()=>{const p=[...pointers.current.values()];return p.length===1?{x:p[0].x,y:p[0].y,d:0}:{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)};};
  const down=e=>{
    if(disabled||locating||searching||tileError||e.button>0||pointers.current.size>=2)return;
    e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,point(e));
    const m=metrics(),prev=gesture.current;
    gesture.current={...m,center:prev?.latestCenter||center,zoom:prev?.latestZoom??zoom,latestCenter:prev?.latestCenter||center,latestZoom:prev?.latestZoom??zoom,dragged:!!prev?.dragged||pointers.current.size===2};
  };
  const move=e=>{
    if(!pointers.current.has(e.pointerId)||!gesture.current)return;
    pointers.current.set(e.pointerId,point(e));const g=gesture.current,m=metrics(),r=e.currentTarget.getBoundingClientRect();
    if(!g.dragged&&Math.hypot(m.x-g.x,m.y-g.y)<5)return;
    g.dragged=true;setMoving(true);
    const nextZoom=g.d&&m.d?clamp(g.zoom+Math.round(Math.log2(m.d/g.d)),3,19):g.zoom;
    const [x,y]=project(g.center[0],g.center[1],nextZoom);
    const p=unproject(x-(m.x-g.x)/r.width*1.5,y-(m.y-g.y)/r.height*height,nextZoom);
    g.latestCenter=p;g.latestZoom=nextZoom;setCenter(p);setZoom(nextZoom);
  };
  const finish=(e,cancelled=false)=>{
    if(!pointers.current.has(e.pointerId))return;
    const g=gesture.current;pointers.current.delete(e.pointerId);
    if(pointers.current.size){const m=metrics();gesture.current={...m,center:g.latestCenter,zoom:g.latestZoom,latestCenter:g.latestCenter,latestZoom:g.latestZoom,dragged:true};return;}
    gesture.current=null;setMoving(false);
    if(!g)return;
    if(cancelled||disabled||tileError){if(selected)setCenter([Number(latitude),Number(longitude)]);else setCenter(g.center);return;}
    if(g.dragged){setChosen(null);select(...g.latestCenter,g.latestZoom);}
    else if(!tileError){const r=e.currentTarget.getBoundingClientRect();setChosen(null);select(...unproject(left+(e.clientX-r.left)/r.width*1.5,top+(e.clientY-r.top)/r.height*height,zoom));}
  };
  const zoomBy=amount=>{setTileError(false);setZoom(z=>clamp(z+amount,3,19));};
  const busy=disabled||locating||searching;
  return <div className="bb-location-map">
    <div className="bb-map-search"><Input aria-label="Search building, area or address" placeholder="Search building, area or address" value={query} disabled={busy} maxLength={200} onChange={e=>{setQuery(e.target.value);setResults([]);setSearchError("");}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();search();}}}/><Button type="button" className="cc-primary-action" disabled={busy||query.trim().length<3} aria-label="Search location" onClick={search}>{searching?<Loader2 size={18} className="animate-spin"/>:<Search size={18}/>}</Button></div>
    {searchError&&<p role="status" className="bb-partner-field-error">{searchError}</p>}
    {results.length>0&&<div className="bb-map-results" aria-label="Search results">{results.map((item,i)=><button key={item.place_id||i} type="button" disabled={busy} onClick={()=>{setChosen(item);setResults([]);setGpsMessage("");select(item.lat,item.lon,17);}}><MapPin size={17}/><span>{item.display_name}</span></button>)}</div>}
    <p className="bb-settings-note">Drag the map or tap to position the pin. Pinch or use + / − to zoom.</p>
    <div className="bb-map-frame">
      <div ref={view} className="bb-location-map-view bb-map-gesture" onPointerDown={down} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} aria-label="Map. Use search, GPS, or advanced coordinates as keyboard alternatives.">
        {tiles.map(tile=><img key={zoom+"/"+tile.x+"/"+tile.y} src={"https://tile.openstreetmap.org/"+zoom+"/"+tile.wrapped+"/"+tile.y+".png"} style={{left:(tile.x-left)/1.5*100+"%",top:(tile.y-top)/height*100+"%"}} alt="" draggable={false} referrerPolicy="strict-origin-when-cross-origin" onError={()=>setTileError(true)}/>)}
        {(selected||moving)&&<MapPin className="bb-location-map-marker" size={30} style={{left:"50%",top:"50%"}}/>}
      </div>
      <div className="bb-map-zoom"><button type="button" aria-label="Zoom in" disabled={busy||zoom>=19} onClick={()=>zoomBy(1)}><Plus size={19}/></button><button type="button" aria-label="Zoom out" disabled={busy||zoom<=3} onClick={()=>zoomBy(-1)}><Minus size={19}/></button></div>
      <button type="button" className="bb-map-gps" aria-label="Use current location" title="Use current location" disabled={busy} onClick={locate}>{locating?<Loader2 className="animate-spin" size={21}/>:<LocateFixed size={21}/>}</button>
      <a className="bb-map-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
    </div>
    {tileError&&<p role="status" className="bb-partner-field-error">Map tiles are unavailable. Search, GPS and manual coordinates still work.</p>}
    {gpsMessage&&<p role="status" className="bb-map-gps-message">{gpsMessage}</p>}
    <div className="bb-map-selection"><MapPin size={18}/><div><strong>{chosen?.display_name|| (selected?"Location selected":"No location selected")}</strong><p>{selected?Number(latitude).toFixed(6)+", "+Number(longitude).toFixed(6):"Search, tap the map or use GPS."}</p></div></div>
    {chosen&&<Button type="button" variant="outline" disabled={busy} onClick={()=>onAddress?.(addressFromResult(chosen))}>Use search result address</Button>}
  </div>;
}
