// Brand-neutral original illustrations shipped with HATOP. Verified sellers can upload
// 1-5 real photographs; they take priority over these generic category illustrations.
const root='/product-assets/';
export function illustrativePhoto(product={}){
 const name=String(`${product.name||''} ${product.category||''}`).toLowerCase();
 if(/dolomit|kapur|kalsium/.test(name))return root+'dolomit.svg';
 if(/jagung|corn|maize/.test(name))return root+'jagung.svg';
 if(/pakan|feed|ayam|ternak/.test(name))return root+'pakan.svg';
 if(/tali|rafia|rope/.test(name))return root+'rafia.svg';
 if(/sarung|glove/.test(name))return root+'sarung-tangan.svg';
 if(/polybag|semai/.test(name))return root+'polybag.svg';
 if(/benih|seed|kangkung|bibit/.test(name))return root+'benih.svg';
 return root+'benih.svg';
}
