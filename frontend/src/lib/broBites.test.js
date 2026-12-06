import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {BRO_BITES,indiaDayIndex,nextStory,readingTimeMs,storyOrder,recordStory} from "./broBites.js";
test("rotation changes at midnight in India",()=>{
 const a=indiaDayIndex(new Date("2026-12-04T18:29:59Z"));
 const b=indiaDayIndex(new Date("2026-12-04T18:30:00Z"));
 assert.equal(b,nextStory(a,1));
 assert.equal(indiaDayIndex(new Date("2026-12-04T20:00:00Z")),b);
});
test("navigation wraps and all editorial seeds have sources and credits",()=>{
 assert.equal(nextStory(0,-1),BRO_BITES.length-1);
 assert.equal(nextStory(BRO_BITES.length-1,1),0);
 assert.equal(new Set(BRO_BITES.map(s=>s.id)).size,BRO_BITES.length);
 for(const s of BRO_BITES){assert.ok(s.source.startsWith("https://"));assert.ok(s.photoPage.startsWith("https://"));assert.ok(s.photoAuthor&&s.license&&s.explanation);if(s.format==="quiz")assert.ok(s.options[s.correct]);}
});

test("inline facts are concise and reading time scales with length",()=>{
 for(const story of BRO_BITES){assert.ok(story.fact.length>60);assert.ok(story.fact.split(/\s+/).length<=25);assert.ok(readingTimeMs(story)>=10000&&readingTimeMs(story)<=30000);}
 assert.ok(readingTimeMs({category:"Test",fact:"word ".repeat(50)})>readingTimeMs({category:"Test",fact:"short fact"}));
});

test("curated editorial edition contains all thirteen surprising discoveries",()=>{
 assert.deepEqual(BRO_BITES.map(s=>s.id),["harappa","samosa","pepper","chilli","haleem","flavour","puri","cashew","sugar","assamtea","darjeeling","pineapple","mulligatawny"]);
 for(const s of BRO_BITES){assert.ok(s.title.length>=10&&s.title.length<=55);assert.ok(s.image.startsWith("https://"));assert.notEqual(s.title,"Did you know?");}
});

test("unseen stories precede previously viewed stories without losing navigation",()=>{
 const date=new Date("2026-12-04T12:00:00Z");
 const first=storyOrder(BRO_BITES,[],date);
 const history=[first[0].id,first[1].id];
 const next=storyOrder(BRO_BITES,history,date);
 assert.ok(!history.includes(next[0].id));
 assert.equal(new Set(next.map(s=>s.id)).size,BRO_BITES.length);
 assert.deepEqual(next.slice(-2).map(s=>s.id),history);
 const all=first.map(s=>s.id);
 assert.notEqual(storyOrder(BRO_BITES,all,date)[0].id,all.at(-1));
 assert.deepEqual(recordStory(all,first[0].id),[first[0].id]);
 assert.deepEqual(recordStory(["invalid",first[1].id,first[1].id],first[0].id),[first[1].id,first[0].id]);
});

test("public location landing never renders food stories; chooser retains them",()=>{
 const landing=readFileSync(new URL("../components/home/LocationLandingPage.jsx",import.meta.url),"utf8");
 const login=readFileSync(new URL("../routes/(auth)/login.jsx",import.meta.url),"utf8");
 assert.doesNotMatch(landing,/BroBites/);
 assert.match(landing,/loc-account-invitation/);
 assert.match(landing,/<LocationCard/);
 assert.match(login,/<BroBites variant="login"/);
 assert.ok(login.indexOf('className="bb-access-customer"')<login.indexOf('<BroBites variant="login"'));
});

test("login discovery shows full curated facts with accessible rotation controls",()=>{
 const source=readFileSync(new URL("../components/home/BroBites.jsx",import.meta.url),"utf8");
 assert.match(source,/variant === "login" \? \(/);
 assert.match(source,/<h3 className="bb-bites-display">\{story.title\}<\/h3>/);
 assert.match(source,/<p className="bb-bites-inline-fact">\{story.fact\}<\/p>/);
 assert.doesNotMatch(source,/bb-discovery-answer|revealed &&/);
 assert.match(source,/prefers-reduced-motion: reduce/);
 assert.match(source,/playing&&!hover&&!focused&&!credits&&visible&&pageVisible&&!touching/);
 assert.match(source,/window\.setTimeout\(\(\)=>setIndex/);
 assert.match(source,/Pause food stories/);
 assert.match(source,/Previous food story/);
 assert.match(source,/Next food story/);
});
