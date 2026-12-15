import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as oauth from '../supabase/functions/_shared/paymentOAuth.ts';
import * as domain from '../supabase/functions/_shared/paymentDomain.ts';
import * as pref from '../supabase/functions/_shared/paymentPreference.ts';
const source=fs.readFileSync(new URL('../supabase/functions/oficia-payments/index.ts',import.meta.url),'utf8').replace(/import[\s\S]*?from\s*"[^"]+";/g,'');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
async function resume(changed={}) {
 const order={id:'00000000-0000-0000-0000-000000000001',booking_id:'booking',client_id:'client',owner_id:'owner',preference_id:'123-abc',collector_id:'123',marketplace_cents:2000,total_cents:10000,status:'pending',expires_at:new Date(Date.now()+60000).toISOString(),checkout_url:'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=123-abc'};
 const canonical={id:'123-abc',external_reference:order.id,collector_id:123,marketplace_fee:20,items:[{currency_id:'MXN',quantity:1,unit_price:100}],init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=123-abc',...changed};
 const raw=Buffer.alloc(32,1),key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=Buffer.from(iv).toString('base64url')+'.'+Buffer.from(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode('APP_USR-private'))).toString('base64url');
 const updates=[],requests=[];let handler;
 const client={auth:{getUser:async()=>({data:{user:{id:'client'}}})},rpc:async(name,{p_action})=>{
  assert.equal(name,'mp_service');assert.equal(p_action,'get_connection');return {data:{active:true,sandbox:true,collector_id:'123',access_cipher:cipher,expires_at:new Date(Date.now()+86400000).toISOString()}};
 },from:()=>{let update;return {select(){return this;},eq(){if(update)updates.push(update);return this;},single:async()=>({data:order}),update(v){update=v;return this;},then(resolve){resolve({error:null});}};}};
 const remote=async(url,options)=>{requests.push(url);assert.equal(options.method,'GET');assert.equal(options.headers.Authorization,'Bearer APP_USR-private');return Response.json(canonical);};
 const values={SUPABASE_URL:'https://backend.example',OFICIA_ORIGIN:'https://oficia.example',MP_SANDBOX:'true',MP_SPLIT_ENABLED:'true',MP_TOKEN_ENCRYPTION_KEY:raw.toString('base64')};
 new Function('createClient','OAuthFailure','oauthFailure','oauthReturn','normalizeOAuthToken','verifySellerAccount','hash','checkoutPreferenceURL','restoredPreferenceURL','Deno','fetch',code)(()=>client,oauth.OAuthFailure,oauth.oauthFailure,oauth.oauthReturn,oauth.normalizeOAuthToken,oauth.verifySellerAccount,domain.hash,pref.checkoutPreferenceURL,pref.restoredPreferenceURL,{env:{get:k=>values[k]},serve:h=>handler=h},remote);
 const result=await handler(new Request('https://backend.example/functions/v1/oficia-payments',{method:'POST',headers:{Authorization:'Bearer client-session','Content-Type':'application/json'},body:JSON.stringify({action:'resume',bookingId:'booking'})}));
 return {result,data:await result.json(),updates,requests};
}
test('reanudar reserva antigua consulta preferencia y repara solo URL sin crear otro pago',async()=>{
 const {result,data,updates,requests}=await resume();assert.equal(result.status,200);assert.match(data.url,/^https:\/\/www\.mercadopago\.com\.mx\//);assert.equal(data.bookingId,'booking');assert.deepEqual(updates,[{checkout_url:data.url}]);assert.equal(requests.length,1);
});
test('preferencia alterada no se guarda ni se entrega al cliente',async()=>{
 const {result,data,updates}=await resume({collector_id:456});assert.equal(result.status,409);assert.equal(data.url,undefined);assert.equal(updates.length,0);
});
