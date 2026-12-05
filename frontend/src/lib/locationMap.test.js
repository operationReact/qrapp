import test from "node:test";
import assert from "node:assert/strict";
import {project,unproject,validCoordinates,gpsError,addressFromResult} from "./locationMap.js";
test("map projection round trips across zoom levels",()=>{for(const z of [3,5,12,17,19])for(const [expectedLat,expectedLon] of [[17.44,78.35],[0,0],[-33.86,151.21],[40.71,-74.01],[0,-179.9],[0,179.9]]){const [x,y]=project(expectedLat,expectedLon,z);const [lat,lon]=unproject(x,y,z);assert.ok(Math.abs(lat-expectedLat)<1e-8);assert.ok(Math.abs(lon-expectedLon)<1e-8);}});
test("coordinates require both finite values in range",()=>{assert.equal(validCoordinates("",78),false);assert.equal(validCoordinates(91,78),false);assert.equal(validCoordinates(17,181),false);assert.equal(validCoordinates("0","0"),true);});
test("GPS errors explain how to enable location",()=>{for(const code of [1,2,3])assert.match(gpsError(code),/Turn on Location|Turn on device Location/);});
test("address mapping leaves missing fields empty and validates PIN",()=>{assert.deepEqual(addressFromResult({address:{road:"Main Road",house_number:"12",city:"Hyderabad",state:"Telangana",postcode:"500081"}}),{addressLine1:"12 Main Road",city:"Hyderabad",district:"",stateUt:"Telangana",pinCode:"500081"});assert.equal(addressFromResult({address:{postcode:"invalid"}}).pinCode,"");});
