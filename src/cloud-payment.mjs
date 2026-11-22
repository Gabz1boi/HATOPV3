// Pure HATOP payment presentation and public catalogue guards.
export function shippingDeposit({subtotal,shipping,serviceFee}){
 const amounts=[subtotal,shipping,serviceFee];
 if(amounts.some(n=>!Number.isSafeInteger(n)||n<0))throw new TypeError('Nilai transaksi tidak valid');
 const total=subtotal+shipping+serviceFee;
 if(!Number.isSafeInteger(total))throw new TypeError('Total transaksi tidak valid');
 const dp=Math.floor(shipping/2); // contractual model in current proposal
 return {total,dp,cod:total-dp};
}
export function trustedQrisUrl(raw){
 try {const url=new URL(raw); return url.protocol==='https:' && ['api.sandbox.midtrans.com','api.midtrans.com'].includes(url.hostname) && /^\/v[24]\/qris\//.test(url.pathname);}catch{return false;}
}
export function successfulQrisStatus(notification){return notification?.transaction_status==='settlement' && notification?.payment_type==='qris' && notification?.fraud_status!=='deny';}
export function publicListing(listing){return Boolean(listing?.active && listing.store?.approved && !listing.store?.demo && listing.product?.local_verified && !/\bdemo\b/i.test(String(listing.store?.name||'')));}

/** Payment amount selected by customer, independently revalidated by backend. */
export function choosePrepayment({subtotal,shipping,serviceFee},chosen){
 const {total,dp}=shippingDeposit({subtotal,shipping,serviceFee});
 if(dp<=0)throw new Error('Ongkir harus ditetapkan sebelum pembayaran');
 if(!Number.isSafeInteger(chosen))throw new Error('Nominal QRIS harus bilangan bulat');
 if(chosen<dp)throw new Error('Nominal di bawah minimum 50% ongkir');
 if(chosen>total)throw new Error('Nominal melebihi maksimum total belanja');
 return {total,minimum:dp,prepaid:chosen,cod:total-chosen};
}
export function paymentChoices({subtotal,shipping,serviceFee}){
 const {total,dp}=shippingDeposit({subtotal,shipping,serviceFee});
 const options=[dp,shipping,Math.floor(total/2),total].filter(n=>n>=dp && n<=total);
 return {total,min:dp,options:[...new Set(options)].sort((a,b)=>a-b)};
}
