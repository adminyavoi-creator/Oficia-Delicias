import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveWebhookPayment} from '../supabase/functions/_shared/paymentWebhook.ts';
const id='00000000-0000-0000-0000-000000000001';
const order={id,owner_id:'host',collector_id:'123'};
function deps(payment={id:'999',collector_id:'123',external_reference:id}) {return {
 findOrder:async key=>key===id?order:null,findCollectorOrder:async collector=>collector==='123'?order:null,
 credentials:async owner=>{assert.equal(owner,'host');return {token:'private'};},
 fetchPayment:async(id,token)=>{assert.equal(id,'999');assert.equal(token,'private');return payment;},
};}
test('webhook global sin order resuelve mediante pago canónico',async()=>{
 const r=await resolveWebhookPayment(null,'123','999',deps());assert.equal(r.order.id,id);
});
test('webhook por preferencia conserva referencia sin datos de usuario en body',async()=>{
 const r=await resolveWebhookPayment(id,undefined,'999',deps());assert.equal(r.order.id,id);
});
test('rechaza referencia, recurso o collector alterados',async()=>{
 for(const change of [{id:'998'},{collector_id:'456'},{external_reference:'otro'}]) await assert.rejects(resolveWebhookPayment(null,'123','999',deps({id:'999',collector_id:'123',external_reference:id,...change})));
});
test('cuenta desconocida y referencia inválida no usan credenciales',async()=>{
 const bad={findOrder:()=>{throw Error('unexpected');},findCollectorOrder:async()=>null,credentials:()=>{throw Error('unexpected');},fetchPayment:()=>{throw Error('unexpected');}};
 assert.equal(await resolveWebhookPayment(null,'456','999',bad),null);
 assert.equal(await resolveWebhookPayment('invalido','123','999',bad),null);
});
