import test from "node:test";import assert from "node:assert/strict";import{readFileSync}from"node:fs";
const panel=readFileSync(new URL("../components/admin/MenuImageBatchPanel.jsx",import.meta.url),"utf8");
const route=readFileSync(new URL("../routes/admin/(menu)/menu.jsx",import.meta.url),"utf8");
test("durable queue UI keeps polling and exposes start, pause, resume, cancel and item states",()=>{for(const x of ["startMenuImageBatch","controlMenuImageBatch","refetchInterval","counts.DONE","WAITING","FAILED","SKIPPED","CANCELLED","unitOutputUsd","nextRequestAt","Closing this screen"])assert.ok(panel.includes(x),x);assert.ok(!route.includes("setImageBatchActive"));assert.ok(route.includes("MenuImageBatchPanel compact"));});
