// Customer-facing launch gate. Keep checkout code for the later release.
export const PREORDER_LAUNCHED = true;
// API is authoritative. Do not fabricate a count or make unavailable items
// orderable. The date sent to Spring is a local India business timestamp.
export function orderingAvailability(item) {
 return item?.orderingAvailability || (item?.tag?.name==="PreOrderOnly"?"PREORDER_ONLY":"REGULAR_ONLY");
}
export const isPreOrderOnly = item => orderingAvailability(item)==="PREORDER_ONLY";
export const allowsPreOrder = item => ["BOTH","PREORDER_ONLY"].includes(orderingAvailability(item));
export function eligiblePreOrderItems(items,locationId){
 return (Array.isArray(items)?items:[]).filter(item=>allowsPreOrder(item)&&item.productType!=="RETAIL_PRODUCT"&&item.available!==false&&item.isHidden!==true&&item.stockStatus!=="OUT_OF_STOCK"&&Number(item.price)>0&&(!locationId||String(item.locationId)===String(locationId)));
}
export function nextPreOrderSchedule(now=new Date()){
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const part=type=>Number(date.find(x=>x.type===type).value);
 const next=new Date(Date.UTC(part("year"),part("month")-1,part("day"),12));
 do{next.setUTCDate(next.getUTCDate()+1)}while(next.getUTCDay()===0||next.getUTCDay()===6);
 return {scheduledAt:next.toISOString().slice(0,19),label:new Intl.DateTimeFormat("en-IN",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}).format(next)};
}
export function isCustomerCheckout(from){return from==="/cart"||from==="/pre-orders";}
const draftKey=locationId=>"bb-preorder-draft:"+locationId;
export function readPreOrderDraft(locationId){try{return JSON.parse(sessionStorage.getItem(draftKey(locationId))||"{}")}catch{return {}}}
export function savePreOrderDraft(locationId,quantities){try{sessionStorage.setItem(draftKey(locationId),JSON.stringify(quantities))}catch{}}
export function clearPreOrderDraft(locationId){try{sessionStorage.removeItem(draftKey(locationId))}catch{}}
