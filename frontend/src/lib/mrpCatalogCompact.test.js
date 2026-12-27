import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMrpPhotoUrl } from "./mrpPhotoImport.js";
import { atLocation, countMovement, createBody, priceWithoutGst, productForm, productProblem, updateBody } from "./mrpProduct.js";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const sheet=read("../components/mrp/ProductSheet.jsx"),ai=read("../components/mrp/PackPhotoAi.jsx"),page=read("../routes/admin/(menu)/mrp-product.jsx");
const saved={id:9,name:"Oreo",brand:"Cadbury",variantIdentity:"DEFAULT",categoryName:"Biscuits",isVeg:true,mrp:40,costPrice:0,active:true,taxProfileId:3,hsnSac:"1905",assignments:[{locationId:2,locationProductId:5,visible:false,available:true,availableQuantity:4,lowStockThreshold:6}]};
test("editing a product keeps what the form doesn't show and never sends stock",()=>{
 const product=atLocation(saved,"2"),body=updateBody({...productForm(product),mrp:"50"},"2",product,product.assignment);
 assert.deepEqual([body.mrp,body.costPrice,body.visible,body.taxProfileId,body.hsnSac,body.lowStockThreshold,body.variantIdentity],[50,0,false,3,"1905",6,""]);
 for(const key of ["initialStock","stockQuantity","availableQuantity"])assert.ok(!(key in body),key);
 assert.equal(product.stock.label,"Running low");
});
test("a new product needs a name and MRP; cost and stock may be left empty",()=>{
 const form=productForm();
 assert.equal(productProblem(form,true).field,"name");
 assert.equal(productProblem({...form,name:"A"},true).field,"mrp");
 assert.equal(productProblem({...form,name:"A",mrp:"20"},true),null);
 assert.equal(productProblem({...form,name:"A",mrp:"20",initialStock:"1.5"},true).field,"initialStock");
 assert.deepEqual([createBody({...form,name:" A ",mrp:"20"},"2").initialStock,createBody({...form,name:" A ",mrp:"20"},"2").name],[0,"A"]);
});
test("profit is worked out on the price without GST once a rate is chosen",()=>{
 assert.equal(priceWithoutGst({mrp:40,taxProfileId:9,taxableAmount:28.57}),28.57);
 assert.equal(priceWithoutGst({mrp:40,taxProfileId:null,taxableAmount:40}),40);
 const form={...productForm(),name:"Cola",mrp:"40",taxProfileId:"9",hsnSac:"2202 10"};
 assert.deepEqual([createBody(form,"2").taxProfileId,createBody(form,"2").hsnSac],[9,"220210"]);
 assert.equal(createBody(productForm(),"2").taxProfileId,null);
 assert.equal(productProblem({...form,hsnSac:"22"},true).field,"hsnSac");
});
test("a stock count records only the difference",()=>{
 assert.deepEqual(countMovement(0,"24",2),{locationId:2,movementType:"ADD_STOCK",quantity:24,reason:"Stock count: counted 24, was 0"});
 assert.equal(countMovement(10,"4",2).movementType,"REDUCE_STOCK");
 for(const same of ["10","","-1","2.5"])assert.equal(countMovement(10,same,2),null,same);
});
test("image import only allows public HTTPS addresses",()=>{
 assert.equal(parseMrpPhotoUrl("https://images.example.com/photo.png").hostname,"images.example.com");
 for(const v of ["http://example.com/x","https://user:pass@example.com/x","https://127.0.0.1/x","https://localhost/x","https://test.internal/x","https://example.com:8080/x"]) assert.throws(()=>parseMrpPhotoUrl(v));
});

test("location settings use narrow payloads and AI photos need approval",()=>{
 assert.match(sheet,/settings\(\{ visible \}\)/);
 assert.match(sheet,/settings\(\{ lowStockThreshold: n \}\)/);
 for(const text of ["Compare them closely","approveProductAiImage","Customers don't see it until"])assert.ok(ai.includes(text),text);
});

test("dedicated retail category studio preserves category management and preview approval",()=>{
 const component=readFileSync(new URL("../components/admin/ProductCategoryImages.jsx",import.meta.url),"utf8");
 const categories=read("../routes/admin/(menu)/mrp-categories.jsx");
 for(const token of ["createMrpProductCategory","renameMrpProductCategory","deleteMrpProductCategory","uploadCategoryImage","reuseCategoryImage","setMrpProductCategoryVideo","generateCategoryImage","applyGeneratedCategoryImage","home-product-category-images","Use this picture"]) assert.ok(component.includes(token),token);
 assert.match(page,/to="\/admin\/mrp-categories"/);
 assert.match(categories,/RoleGuard roles=\{\[ROLE.SUPER_ADMIN, ROLE.ADMIN, ROLE.MANAGER\]\}/);
 assert.match(component,/applyGeneratedCategoryImage\(preview.id, locationId, preview.url\)/);
});
