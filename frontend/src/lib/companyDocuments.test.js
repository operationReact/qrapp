import assert from "node:assert/strict";
import test from "node:test";
import { categoryFrom, documentsError, expiry, fileProblem, sizeWords, titleFrom } from "./companyDocuments.js";

test("says when a paper needs renewing", () => {
  assert.equal(expiry(null, "2026-12-28"), null);
  assert.deepEqual(expiry("2026-12-27", "2026-12-28"), { state: "over", text: "Expired 27 Dec 2026" });
  assert.equal(expiry("2026-12-28", "2026-12-28").text, "Expires today");
  assert.equal(expiry("2026-12-29", "2026-12-28").text, "Expires in 1 day");
  assert.equal(expiry("2027-02-11", "2026-12-28").state, "soon");
  assert.deepEqual(expiry("2027-02-12", "2026-12-28"), { state: "fine", text: "Valid till 12 Feb 2027" });
});
test("suggests a name and a type from the file name", () => {
  assert.equal(titleFrom("GST_certificate-2026.pdf"), "GST certificate 2026");
  assert.equal(titleFrom("IMG_20261228.jpg"), "");
  assert.equal(titleFrom("Screenshot 1.png"), "");
  assert.equal(categoryFrom("PAN card Peddiraju"), "IDENTITY");
  assert.equal(categoryFrom("company expansion plan"), null);
  assert.equal(categoryFrom("FSSAI licence"), "LICENCE");
  assert.equal(categoryFrom("LLP agreement"), "REGISTRATION");
});
test("explains problems plainly", () => {
  assert.match(fileProblem({ size: 16 * 1024 * 1024 }), /15 MB/);
  assert.equal(fileProblem({ size: 10 }), null);
  assert.equal(sizeWords(2 * 1048576), "2.0 MB");
  assert.equal(sizeWords(10), "1 KB");
  assert.match(documentsError({ response: { status: 409, data: { message: "director_signs" } } }), /another one first/);
  assert.match(documentsError({}), /No connection/);
});
