export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export const project=(lat,lon,z)=>{const n=2**z,r=clamp(lat,-85.05112878,85.05112878)*Math.PI/180;return [(lon+180)/360*n,(1-Math.asinh(Math.tan(r))/Math.PI)/2*n];};
export const unproject=(x,y,z)=>{const n=2**z;return [Math.atan(Math.sinh(Math.PI*(1-2*clamp(y,0,n)/n)))*180/Math.PI,((x/n*360+180)%360+360)%360-180];};
export const validCoordinates=(lat,lon)=>String(lat??"").trim()!==""&&String(lon??"").trim()!==""&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lon))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lon))<=180;
export function gpsError(code) {
  if(code===1)return "Location permission is blocked. Turn on device Location (GPS), then allow location access for Bro & Bro in your browser or app settings and try again.";
  if(code===2)return "Your current location is unavailable. Turn on Location (GPS) in your device settings, check your signal, then try again.";
  if(code===3)return "Location request timed out. Turn on Location (GPS), move to an area with a clearer signal and try again.";
  return "Current location is unavailable on this device. Enable location services or search for an address.";
}
export function addressFromResult(result) {
  const a=result?.address||{};
  return {addressLine1:[a.house_number,a.road||a.pedestrian||a.building].filter(Boolean).join(" ").slice(0,255),city:String(a.city||a.town||a.village||a.municipality||"").slice(0,120),district:String(a.state_district||a.county||"").slice(0,120),stateUt:String(a.state||""),pinCode:/^\d{6}$/.test(a.postcode||"")?a.postcode:""};
}
