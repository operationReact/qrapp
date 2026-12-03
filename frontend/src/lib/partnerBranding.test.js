import test from "node:test";
import assert from "node:assert/strict";
import { getPartnerGreeting, getPartnerLogoUrl, getPartnerReference, hasDistinctPartnerLegalName } from "./partnerBranding.js";

const kolkataDate = (value) => new Date(`${value}+05:30`);

test("getPartnerGreeting uses morning before noon in Asia/Kolkata", () => {
  assert.equal(getPartnerGreeting(kolkataDate("2026-10-09T11:59:59")), "Good morning");
});

test("getPartnerGreeting switches to afternoon at noon in Asia/Kolkata", () => {
  assert.equal(getPartnerGreeting(kolkataDate("2026-10-09T12:00:00")), "Good afternoon");
  assert.equal(getPartnerGreeting(kolkataDate("2026-10-09T16:59:59")), "Good afternoon");
});

test("getPartnerGreeting switches to evening at 5 PM and remains correct after midnight", () => {
  assert.equal(getPartnerGreeting(kolkataDate("2026-10-09T17:00:00")), "Good evening");
  assert.equal(getPartnerGreeting(kolkataDate("2026-10-10T00:00:00")), "Good morning");
});

test("getPartnerLogoUrl keeps the registered partner logo distinct from the Bro logo", () => {
  assert.equal(
    getPartnerLogoUrl({ partnerCode: "URBANWRK", logoUrl: "/bro-logo.png" }),
    "/assets/partners/urban-work-logo.png",
  );
  assert.equal(
    getPartnerLogoUrl({ partnerCode: "OTHER", logoUrl: "/assets/partners/other.png" }),
    "/assets/partners/other.png",
  );
});

test("uploaded partner logo takes precedence over legacy static branding", () => {
  const url = "https://media.example.test/locations/partner-logos/example.png";
  assert.equal(getPartnerLogoUrl({ partnerCode: "URBANWRK", logoUrl: url }), url);
});

test("generated UrbanWrk codes use the existing logo without matching unrelated partners",()=>{
 const code="URBANWRK-0123456789ABCDEF0123";
 assert.equal(getPartnerLogoUrl({partnerCode:code}),"/assets/partners/urban-work-logo.png");
 const url="https://media.example.test/locations/partner-logos/new.png";
 assert.equal(getPartnerLogoUrl({partnerCode:code,logoUrl:url}),url);
 assert.equal(getPartnerLogoUrl({partnerCode:"URBANWRKOTHER-0123456789ABCDEF0123"}),null);
});

test("short partner reference is stable for existing partners and new records",()=>{
 const partner={id:2,partnerCode:"CYBERTOWERS-7BE4EA46057B4751823B",displayName:"CYBER TOWERS"};
 assert.equal(getPartnerReference(partner),"PRT-0002");
 assert.equal(getPartnerReference({...partner,displayName:"Renamed"}),"PRT-0002");
 assert.equal(getPartnerReference({id:12345}),"PRT-12345");
 assert.equal(getPartnerReference({id:2,partnerReference:"PRT-0002"}),"PRT-0002");
 assert.equal(getPartnerReference({}),"—");
});
test("legal name is only repeated in profile heading when distinct",()=>{
 assert.equal(hasDistinctPartnerLegalName({displayName:"Cyber Towers",legalName:" CYBER   TOWERS "}),false);
 assert.equal(hasDistinctPartnerLegalName({displayName:"Cyber Towers",legalName:"Cyber Towers Private Limited"}),true);
});
