import test from "node:test";
import assert from "node:assert/strict";
import {BRO_BITES,indiaDayIndex,nextStory,readingTimeMs} from "./broBites.js";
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

test("curated editorial edition contains all nine surprising discoveries",()=>{
 assert.deepEqual(BRO_BITES.map(s=>s.id),["harappa","samosa","pepper","chilli","haleem","flavour","puri","cashew","sugar"]);
 for(const s of BRO_BITES){assert.ok(s.title.length>=10&&s.title.length<=55);assert.ok(s.image.startsWith("https://"));assert.notEqual(s.title,"Did you know?");}
});
