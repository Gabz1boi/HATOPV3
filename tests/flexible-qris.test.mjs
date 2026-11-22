import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentChoices, choosePrepayment } from '../src/cloud-payment.mjs';

test('QRIS amount permits exactly 50% shipping through whole order',()=>{
 const order={subtotal:52000,shipping:20000,serviceFee:20000};
 assert.deepEqual(paymentChoices(order),{total:92000,min:10000,options:[10000,20000,46000,92000]});
 assert.deepEqual(choosePrepayment(order,10000),{total:92000,minimum:10000,prepaid:10000,cod:82000});
 assert.deepEqual(choosePrepayment(order,92000),{total:92000,minimum:10000,prepaid:92000,cod:0});
 assert.throws(()=>choosePrepayment(order,9999),/minimum/i);
 assert.throws(()=>choosePrepayment(order,92001),/maksimum/i);
});

test('odd shipping rounds minimum down in rupiah',()=>{
 assert.equal(choosePrepayment({subtotal:1000,shipping:101,serviceFee:0},50).minimum,50);
});

test('a store still named as a sample store is never presented as a live seller', async()=>{
 const {publicListing}=await import('../src/cloud-payment.mjs');
 assert.equal(publicListing({active:true,store:{approved:true,demo:false,name:'Toko DEMO Laguboti'},product:{local_verified:true,name:'Benih Bayam'}}),false);
});
