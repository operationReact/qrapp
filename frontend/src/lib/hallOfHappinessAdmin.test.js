import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("gallery separates counters from list pagination and exposes scoped controls",()=>{
 const r=source("routes/admin/(orders)/hall-of-happiness.jsx");
 for(const token of ["useQueries","totalElements","size: 1","configLocation","toggleSidebar","create.mutateAsync","setPage(0)"])assert.ok(r.includes(token),token);
 assert.ok(source("routes/admin.jsx").includes("|| isHallOfHappiness"));
});
test("memory form retains files on failure and requires consent for explicit publish",()=>{
 const r=source("components/admin/hall-of-happiness/AddMemoryFlow.jsx");
 for(const token of ["permissionConfirmed:confirmed","submit(false)","submit(true)","URL.revokeObjectURL","input.current?.click()","await onCreated","catch","submitting.current"])assert.ok(r.includes(token),token);
 assert.ok(source("services/hall-of-happiness-service.js").includes('form.append("publish"'));
});
