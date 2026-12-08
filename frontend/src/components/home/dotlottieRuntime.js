import { DotLottie } from "@lottiefiles/dotlottie-web";
import wasmUrl from "@lottiefiles/dotlottie-web/dotlottie-player.wasm?url";
import packages from "virtual:bb-motion-packages";

DotLottie.setWasmUrl(new URL(wasmUrl,window.location.href).href);
export function createDotLottieScene(canvas,key,onFrame,onFailure){
 const encoded=packages[key];if(!encoded)throw new Error("Unknown motion scene");
 const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
 const player=new DotLottie({canvas,data:bytes.buffer,autoplay:true,loop:false,
   layout:{fit:"cover",align:[.5,.5]},
   renderConfig:{autoResize:true,devicePixelRatio:Math.min(window.devicePixelRatio||1,2),freezeOnOffscreen:true}});
 player.addEventListener("render",event=>onFrame(event.currentFrame));
 player.addEventListener("loadError",onFailure);
 return player;
}
