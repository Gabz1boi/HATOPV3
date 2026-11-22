import test from 'node:test';
import assert from 'node:assert/strict';
import { productPhotos } from '../src/cloud-product.mjs';
import { illustrativePhoto } from '../src/product-images.mjs';

test('each generic product has a local, stable illustration',()=>{
 const names=['Benih kangkung','Polybag semai','Pakan ternak','Jagung giling','Dolomit pertanian','Sarung tangan kerja','Tali rafia'];
 assert.equal(new Set(names.map(name=>illustrativePhoto({name}))).size,7);
 for(const name of names)assert.match(illustrativePhoto({name}),/^\/product-assets\/[\w-]+\.svg$/);
});
test('real photos outrank the local category illustration and no unsafe URL is accepted',()=>{
 const listing={id:'123'};
 assert.deepEqual(productPhotos(listing,{image_url:'/product-assets/benih.svg'},[{listing_id:'123',position:1,image_url:'https://images.example.test/real.webp'}]),['https://images.example.test/real.webp','/product-assets/benih.svg']);
 assert.deepEqual(productPhotos(listing,{image_url:'javascript:alert(1)'},[]),[]);
});
