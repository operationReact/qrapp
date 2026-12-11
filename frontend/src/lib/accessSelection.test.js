import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const route=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../styles/auth-login.css",import.meta.url),"utf8");
const view=route.slice(route.indexOf("if (!selectedPortal) {"),route.indexOf('className="auth-login-page bb-role-login"'));
const premiumCss=css.slice(css.indexOf("/* Premium account chooser:"));
test("access picker retains all four portal actions and customer priority",()=>{
 assert.match(view,/choosePortal\("customer"\)/);
 assert.match(view,/portal: "partner", title: "Partner Login"/);
 assert.match(view,/portal: "vendor", title: "Supplier Login"/);
 assert.match(view,/portal: "operator", title: "Operator Login"/);
 assert.match(view,/<strong>Customer Login<\/strong>/);
 assert.ok(view.indexOf("bb-access-customer")<view.indexOf("bb-access-business-row"));
 assert.match(view,/onClick=\{\(\) => choosePortal\(portal\)\}/);
 assert.deepEqual([...view.matchAll(/portal: "(operator|vendor|partner)", title:/g)].map(m=>m[1]),["operator","vendor","partner"]);
 assert.match(readFileSync(new URL("../styles/bro-bites.css",import.meta.url),"utf8"),/\.bb-access-business-row\[data-portal="partner"\]\{grid-column:1\/-1/);
});
test("chooser uses optional interactive discovery and retains the original rollback asset",()=>{
 assert.match(view,/<BroBites variant="login" foodMotionPaused=\{foodMotionPaused\} onFoodMotionChange=\{setFoodMotionPaused\}\s*\/>/);
 assert.doesNotMatch(view,/bb-access-hero|bb-access-benefits|bb-access-signature/);
 const asset=readFileSync(new URL("../../public/access-food-refined.webp",import.meta.url));
 assert.equal(createHash("sha1").update("blob "+asset.length+"\0").update(asset).digest("hex"),"cbea9fc7c9683f4cf6a4ba494d5e4745fcbfc780");
});
test("customer action remains primary with brand red accents",()=>{
 const discoveryCss=readFileSync(new URL("../styles/bro-bites.css",import.meta.url),"utf8");
 assert.match(view,/bb-access-page bb-access-premium bb-access-discovery/);
 assert.match(discoveryCss,/\.bb-access-discovery \.bb-access-customer \{[^}]*background:#e51d31/);
 assert.match(discoveryCss,/\.bb-bites-scene-shade \{[^}]*linear-gradient/);
 assert.match(premiumCss,/\.bb-access-premium \.bb-access-business \{[^}]*grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/);
});

test("Bro Bites is secondary to customer and business login, with source credits intact",()=>{
 const discovery=readFileSync(new URL("../components/home/BroBites.jsx",import.meta.url),"utf8");
 assert.ok(view.indexOf("bb-access-business-row")<view.indexOf('<BroBites variant="login"'));
 assert.match(discovery,/<h2 className="bb-discovery-label">Did you know\?/);
 assert.match(discovery,/variant === "login"/);
 assert.match(discovery,/Sources & credits/);
 for(const action of ["choosePortal", "Customer Login", "Partner Login", "Supplier Login"]) assert.ok(view.includes(action));
});

test("chooser keeps live hero copy and real role actions",()=>{
 assert.match(view,/Good food\.<br\/><em>Better breaks\.<\/em>/);
 assert.match(view,/bb-entry-depth-carousel/);
 assert.match(view,/className="bb-entry-depth-card"/);
 assert.doesNotMatch(view,/bb-entry-orbit-ring/);
 const css=readFileSync(new URL("../styles/bro-bites.css",import.meta.url),"utf8");
 assert.match(css,/@keyframes bb-entry-depth-cycle/);
 assert.match(css,/animation:bb-entry-depth-cycle 12s linear infinite/);
 const trajectory=css.match(/@keyframes bb-entry-depth-cycle\{([\s\S]*?)\n\}/)[1];
 const frames=[...trajectory.matchAll(/([\d.]+)%\{transform:([^;]+);opacity:([\d.]+);z-index:(\d+)\}/g)];
 assert.equal(frames.length,49,"Dense uniform samples of a single closed ellipse");
 assert.deepEqual(frames[0].slice(2),frames.at(-1).slice(2),"No discontinuity at the rotation seam");
 assert.match(frames[0][2],/scale\(1\.12\)/);
 assert.match(frames[24][2],/scale\(0\.44\)/);
 assert.ok(frames.every(f=>Number(f[3])>=.88),"No ghosting or disappearing plates");
 for(const dish of ["biryani","breakfast","banquet"])assert.ok(view.includes('key:"'+dish+'"'));
 assert.match(view,/<h1 className="sr-only">Choose account type<\/h1>/);
 assert.ok(view.indexOf('bb-access-brand')<view.indexOf('bb-access-customer'));
});

test("login discovery renders only the current story with natural-height, full-width fact",()=>{
 const discovery=readFileSync(new URL("../components/home/BroBites.jsx",import.meta.url),"utf8");
 const loginStory=discovery.slice(discovery.indexOf('<div className="bb-dyk-story bb-discovery-story"'),discovery.indexOf(') : (',discovery.indexOf('<div className="bb-dyk-story bb-discovery-story"')));
 assert.match(loginStory,/<p[^>]*>\{story\.fact\}/);
 assert.match(loginStory,/\{story\.title\}/);
 assert.doesNotMatch(loginStory,/Reveal the answer/);
 assert.doesNotMatch(loginStory,/BRO_BITES\.map|measure/);
 assert.match(discovery,/BRO_BITES\.map/);
 for(const action of ["Pause food stories","Previous food story","Next food story","Sources & credits"]) assert.ok(discovery.includes(action),action);
});

test("immersive scene has independent motion layers and reduced motion",()=>{assert.match(view,/bb-entry-stage/);assert.match(view,/bb-entry-composition/);assert.doesNotMatch(view,/className="bb-entry-(?:biryani|combo)"/);assert.match(view,/bb-immersive-steam/);assert.doesNotMatch(view,/className="bb-immersive-pause"/);assert.match(view,/onFoodMotionChange=\{setFoodMotionPaused\}/);assert.match(readFileSync(new URL("../styles/bro-bites.css",import.meta.url),"utf8"),/prefers-reduced-motion:reduce/);});

test("login story counter is shown once and navigation remains accessible",()=>{
 const discovery=readFileSync(new URL("../components/home/BroBites.jsx",import.meta.url),"utf8");
 assert.match(discovery,/className="bb-discovery-count" aria-live="polite"/);
 assert.match(discovery,/variant!=="login" && <span className="bb-bites-count"/);
});

test("approved hero and all thirteen editorial illustrations are present as WebP files",()=>{
 const names=["hero","hero-v3","harappa","samosa","pepper","chilli","haleem","flavour","puri","cashew","sugar","assamtea","darjeeling","pineapple","mulligatawny"];
 for(const name of names){
  const bytes=readFileSync(new URL("../../public/premium-artwork/"+name+".webp",import.meta.url));
  assert.ok(bytes.length>10000,"Artwork must be substantive: "+name);
  assert.equal(bytes.toString("ascii",0,4),"RIFF");
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
 }
 assert.match(view,/src:"\/premium-artwork\/entry-food-composition.webp"/);
});

test("entry uses independent food layers and unobtrusive discovery controls",()=>{
 const discovery=readFileSync(new URL("../components/home/BroBites.jsx",import.meta.url),"utf8");
 const styling=readFileSync(new URL("../styles/bro-bites.css",import.meta.url),"utf8");
 assert.match(view,/src:"\/premium-artwork\/entry-food-composition.webp"/);
 assert.doesNotMatch(view,/className="bb-immersive-garnish bb-immersive-mint"/);
 assert.doesNotMatch(view,/\["mint","onion","anise","tomato"\]/);
 assert.match(styling,/aspect-ratio:941\/398/);
 assert.doesNotMatch(discovery,/className="bb-dyk-play"/);assert.match(discovery,/Automatic stories/);assert.match(discovery,/Motion settings/);assert.doesNotMatch(route,/className="bb-live-pause"/);assert.doesNotMatch(route,/bb-signin-motion/);
 assert.match(discovery,/variant!=="login" && <><button type="button"/);
});


test("account chooser retains one-way vapour and invisible loop resets",()=>{
 const discoveryCss=readFileSync(new URL("../styles/bro-bites.css",import.meta.url),"utf8");
 assert.match(view,/className="bb-immersive-steam bb-vapour bb-entry-vapour"/);
 assert.doesNotMatch(route,/className="bb-live-steam bb-vapour"/);
 assert.equal((route.match(/Array\.from\(\{length:6\}/g)||[]).length,1);
 const frames=[...discoveryCss.match(/@keyframes bb-vapour-rise\s*\{([\s\S]*?)\n\}/)[1].matchAll(/(\d+)%\s*\{opacity:([\d.]+);transform:translate3d\([^,]+,(-?\d+)%/g)].map(m=>({phase:Number(m[1]),opacity:Number(m[2]),y:Number(m[3])}));
 assert.equal(frames.length,7);
 assert.equal(frames[0].opacity,0);
 assert.equal(frames.at(-1).opacity,0);
 for(let i=1;i<frames.length;i++)assert.ok(frames[i].y<frames[i-1].y,"Steam must never travel back toward the food");
 assert.match(discoveryCss,/animation:bb-vapour-rise var\(--life\) linear var\(--phase\) infinite/);
 assert.match(discoveryCss,/prefers-reduced-motion:reduce\)\{\s*\.bb-vapour > \.bb-vapour-wisp \{animation:none!important;opacity:0!important/);
 assert.doesNotMatch(route,/className="bb-(?:immersive|live)-pause"/);
});

test("customer sign-in uses high-resolution artwork, simple looping Lottie and no focus-triggered pause",()=>{
 const scene=readFileSync(new URL("../components/home/SigninFoodScene.jsx",import.meta.url),"utf8");
 assert.match(route,/<SigninFoodScene paused=\{foodMotionPaused\}/);
 assert.doesNotMatch(route,/signinMotionSettled|setSigninMotionSettled|bb-food-orbit|bb-orbit-dish/);
 for(const name of ["entry-food-composition","preorder-hero","party-hero"])assert.ok(scene.includes("/premium-artwork/"+name+".webp"));
 assert.match(scene,/renderer:"svg",loop:true,autoplay:true/);
 assert.match(css,/animation:bb-signin-dissolve 9\.6s linear infinite/);
 assert.doesNotMatch(css,/animation:bb-dish-orbit|@keyframes bb-dish-orbit/);
 assert.doesNotMatch(css,/focus-within[^\n]*bb-signin-food-scene/);
 assert.match(css,/prefers-reduced-motion:reduce[\s\S]*?\.bb-signin-food-scene \.bb-signin-food-art \{animation:none!important/);
});

test("cohesive transparent hero artwork preserves reviewed bytes and layer ordering",()=>{
 const bytes=readFileSync(new URL("../../public/premium-artwork/entry-food-composition.webp",import.meta.url));
 assert.equal(bytes.length,109212);
 assert.equal(createHash("sha256").update(bytes).digest("hex"),"9ccedaedc67cc5c6f4cb95a84f7df32aa0371f7a48897c87cc789f5b8e885173");
 assert.equal(bytes.toString("ascii",0,4),"RIFF");assert.equal(bytes.toString("ascii",8,12),"WEBP");
 assert.ok(view.indexOf("bb-entry-vapour")<view.indexOf('className={i===0?"bb-entry-composition bb-entry-depth-image"'));
 assert.doesNotMatch(view,/src="\/customer-login-food-live-v2.webp"/);
 const discovery=readFileSync(new URL("../components/home/BroBites.jsx",import.meta.url),"utf8");
 assert.match(discovery,/Story options/);
});
