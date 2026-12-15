import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutPreferenceURL,restoredPreferenceURL} from '../supabase/functions/_shared/paymentPreference.ts';
const modern='https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=123-abc';
const order={id:'order',preference_id:'123-abc',collector_id:'123',marketplace_cents:2000,total_cents:10000};
const preference={id:'123-abc',external_reference:'order',collector_id:123,marketplace_fee:20,items:[{currency_id:'MXN',quantity:1,unit_price:100}],init_point:modern,sandbox_init_point:'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=123-abc'};
test('pruebas y producción abren init_point y nunca sandbox_init_point',()=>{
 assert.equal(checkoutPreferenceURL(preference),modern);
 assert.throws(()=>checkoutPreferenceURL({sandbox_init_point:preference.sandbox_init_point}));
 assert.throws(()=>checkoutPreferenceURL({init_point:preference.sandbox_init_point}));
});
test('restaura el enlace guardado solo desde preferencia canónica coincidente',()=>{
 assert.equal(restoredPreferenceURL(order,preference),modern);
 for(const change of [{collector_id:'otro'},{external_reference:'otro'},{id:'otra'},{marketplace_fee:19},{items:[{currency_id:'USD',quantity:1,unit_price:100}]},{items:[{currency_id:'MXN',quantity:1,unit_price:101}]}]) assert.throws(()=>restoredPreferenceURL(order,{...preference,...change}));
});
test('no admite enlaces inseguros o dominios parecidos',()=>{
 for(const init_point of ['http://www.mercadopago.com.mx/checkout/v1/redirect','https://www.mercadopago.com.mx.evil.example/checkout/v1/redirect','https://attacker@www.mercadopago.com.mx/checkout/v1/redirect','https://www.mercadopago.com.mx:8443/checkout/v1/redirect']) assert.throws(()=>checkoutPreferenceURL({init_point}));
});
