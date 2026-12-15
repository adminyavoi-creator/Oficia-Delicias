import test from 'node:test';
import assert from 'node:assert/strict';
import {financeAnalytics,periodStart} from '../src/financeAnalytics.ts';
const now=new Date('2026-12-05T01:30:00Z'); // 4 diciembre en Chihuahua
const row={id:'p',owner_id:'owner',booking_id:'b',status:'approved',sandbox:false,total_cents:10000,administration_cents:2000,owner_net_cents:8000,actual_net_cents:8000,processing_cents:500,marketplace_cents:1500,refunded_cents:0,created_at:'2026-11-29T12:00:00Z',paid_at:'2026-12-05T01:00:00Z',payment_id:'1',bookings:{space_id:'a',spaces:{name:'Oficina'}}};
test('ingresos usan día local y fecha de pago aunque la solicitud sea anterior',()=>{
 const d=financeAnalytics([row],'day',false,'',now);
 assert.equal(d.gross,10000);assert.equal(d.net,8000);assert.equal(d.series.length,1);assert.equal(d.series[0].label,'2026-12-04');assert.equal(d.series[0].net,8000);
 assert.equal(periodStart('week',now),'2026-11-30');
});
test('excluye pruebas, reembolsos, pendientes, desfases y futuros del ingreso real',()=>{
 const rows=[row,{...row,id:'test',sandbox:true},{...row,id:'refund',refunded_cents:100},{...row,id:'pending',status:'pending'},{...row,id:'review',actual_net_cents:7999},{...row,id:'future',paid_at:'2026-12-06T12:00:00Z'}];
 const d=financeAnalytics(rows,'month',false,'a',now);
 assert.equal(d.settled.length,1);assert.equal(d.fee,2000);assert.equal(d.processing,500);assert.equal(d.marketplace,1500);
 assert.equal(financeAnalytics(rows,'month',true,'',now).settled.length,1);
 assert.equal(financeAnalytics(rows,'month',false,'different',now).net,0);
});
test('sin pagos no inventa cifras y la serie incluye todos los días del período',()=>{
 const d=financeAnalytics([],'month',false,'',now);assert.equal(d.net,0);assert.equal(d.series.length,4);assert.equal(d.spaces.length,0);
});
