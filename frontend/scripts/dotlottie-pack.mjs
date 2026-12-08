import { deflateRawSync } from "node:zlib";
import { SCENES, createSceneAnimation } from "../src/components/home/campaignScenes.js";

// Deterministic ZIP/Deflate writer for our two known, locally generated files.
// No arbitrary archives, filesystem paths, untrusted input or runtime ZIP library.
function crc32(bytes) {
 let crc=0xffffffff;
 for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
export function packScene(scene){
 const manifest={version:"2",generator:"Bro & Bro Motion Engine",animations:[{id:scene.key}],initial:{animation:scene.key}};
 const entries=[["manifest.json",JSON.stringify(manifest)],["a/"+scene.key+".json",JSON.stringify(createSceneAnimation(scene))]];
 const local=[],central=[];let offset=0;
 for(const [filename,source] of entries){
  const name=Buffer.from(filename),raw=Buffer.from(source),packed=deflateRawSync(raw,{level:9}),crc=crc32(raw);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(name.length,26);
  local.push(h,name,packed);
  const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(8,10);d.writeUInt16LE(33,14);d.writeUInt32LE(crc,16);d.writeUInt32LE(packed.length,20);d.writeUInt32LE(raw.length,24);d.writeUInt16LE(name.length,28);d.writeUInt32LE(offset,42);
  central.push(d,name);offset+=h.length+name.length+packed.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(central.reduce((n,b)=>n+b.length,0),12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
// A lazy virtual JS module contains tiny compressed .lottie packages. This
// works in Vite dev/production and Capacitor without a generated-file checkout.
export function campaignMotionPackages(){
 const id="virtual:bb-motion-packages",resolved="\0"+id;
 return {name:"bb-motion-packages",resolveId(source){if(source===id)return resolved;},load(source){
  if(source!==resolved)return;
  const assets=Object.fromEntries(Object.values(SCENES).map(scene=>[scene.key,packScene(scene).toString("base64")]));
  return "export default "+JSON.stringify(assets)+";";
 }};
}
