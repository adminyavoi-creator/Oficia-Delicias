import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {OAuthFailure,oauthFailure,oauthReturn,normalizeOAuthToken,verifySellerAccount} from '../supabase/functions/_shared/paymentOAuth.ts';
import {hash} from '../supabase/functions/_shared/paymentDomain.ts';
const source=fs.readFileSync(new URL('../supabase/functions/oficia-payments/index.ts',import.meta.url),'utf8').replace(/import[\s\S]*?from\s*"[^"]+";/g,'');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
assert.equal(compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,'La función debe analizarse sin errores de sintaxis');
const code=compiled.outputText;
async function harness({providerError,expired=false,saveError=false,native=false,missingMode=false,marketplaceId="",liveMode=false}={}) {
  let handler,saved;
  const values={SUPABASE_URL:'https://backend.example',OFICIA_ORIGIN:'https://oficia.example',SUPABASE_SERVICE_ROLE_KEY:'test',MP_SANDBOX:'true',MP_MARKETPLACE_USER_ID:marketplaceId,MP_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64')};
  const key=await crypto.subtle.importKey('raw',Buffer.alloc(32,1),'AES-GCM',false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode('verifier'));
  const sealed=Buffer.from(iv).toString('base64url')+'.'+Buffer.from(cipher).toString('base64url');
  const rpc=async(name,{p_action,p_data})=>{
    if(p_action==='consume_state')return {data:expired?null:{owner_id:'owner-1',sandbox:true,verifier_cipher:sealed}};
    if(p_action==='save_connection'){saved=p_data;return saveError?{error:{message:'database unavailable'}}:{data:{ok:true}};}
    throw Error('unexpected rpc');
  };
  const remote=async(url,options)=>{
    if (url === 'https://api.mercadopago.com/users/me') return Response.json({id:123,site_id:'MLM',tags:liveMode?['normal']:['test_user']});
    assert.equal(url,'https://api.mercadopago.com/oauth/token');
    const body=JSON.parse(options.body);
    assert.equal(body.test_token,'false');
    assert.equal(body.redirect_uri,'https://backend.example/functions/v1/oficia-payments/callback');
    assert.equal(body.code_verifier,'verifier');
    return Response.json(providerError?{error:providerError,access_token:'DO_NOT_LEAK'}:{access_token:'APP_USR-private-token',refresh_token:'private-refresh',user_id:123,expires_in:3600,...(missingMode?{}:{live_mode:liveMode})},{status:providerError?400:200});
  };
  const run=new Function('resolveWebhookPayment','createClient','OAuthFailure','oauthFailure','oauthReturn','normalizeOAuthToken','verifySellerAccount','hash','Deno','fetch',code);
  run(undefined,()=>({rpc}),OAuthFailure,oauthFailure,oauthReturn,normalizeOAuthToken,verifySellerAccount,hash,{env:{get:n=>values[n]},serve:h=>handler=h},remote);
  const response=await handler(new Request('https://backend.example/functions/v1/oficia-payments/callback?code=test-code&state='+(native?'a.':'w.')+'random'));
  return {response,saved};
}
test('OAuth exitoso guarda tokens cifrados antes de regresar a /app/',async()=>{
  const {response,saved}=await harness();
  assert.equal(response.status,303);
  assert.equal(response.headers.get('location'),'https://oficia.example/app/?mp_link=connected');
  assert.equal(saved.owner_id,'owner-1');assert.equal(saved.sandbox,true);
  assert.notEqual(saved.access_cipher,'APP_USR-private-token');
  assert.equal(await response.text(),'');
});
test('Android conserva el regreso nativo',async()=>{
  assert.equal((await harness({native:true})).response.headers.get('location'),'oficia://payment-return?mp_link=connected');
});
test('rechazo MP nunca se confunde con cuenta vinculada ni revela respuesta',async()=>{
  const {response,saved}=await harness({providerError:'invalid_client'});
  assert.equal(saved,undefined);assert.match(response.headers.get('location'),/mp_link=invalid_client$/);
  assert.equal(await response.text(),'');
});
test('estado consumido o vencido no intercambia ni guarda credenciales',async()=>{
  const {response,saved}=await harness({expired:true});assert.equal(saved,undefined);assert.match(response.headers.get('location'),/mp_link=expired$/);
});
test('fallo al guardar nunca anuncia éxito',async()=>{
  assert.match((await harness({saveError:true})).response.headers.get('location'),/mp_link=save_failed$/);
});
test('no transmite mensajes arbitrarios del proveedor en el retorno',()=>{
  assert.equal(oauthFailure('secret-token-and-error'),'provider_unavailable');
  assert.equal(new URL(oauthReturn('https://oficia.example','connected')).pathname,'/app/');
});

test('UI solo muestra mensajes conocidos, nunca códigos ni tokens recibidos',async()=>{
 const {paymentLinkNotice}=await import('../src/paymentReturn.ts');
 assert.equal(paymentLinkNotice('access_token=secret'),'');
 assert.match(paymentLinkNotice('invalid_client'),/ajuste de Oficia/);
 assert.match(paymentLinkNotice('expired'),/venció/);
});

test('MP sin live_mode conserva el ambiente según la credencial y se guarda',async()=>{
 const {response,saved}=await harness({missingMode:true});assert.equal(saved.sandbox,true);assert.match(response.headers.get('location'),/mp_link=connected$/);
});
test('ambiente se valida por identidad canónica del vendedor y no por prefijo',()=>{
 const d={access_token:'APP_USR-private',refresh_token:'refresh',user_id:123,expires_in:3600};
 assert.equal(normalizeOAuthToken(d).live_mode,undefined);
 assert.equal(verifySellerAccount({id:123,site_id:'MLM',tags:['test_user']},123,true),true);
 assert.equal(verifySellerAccount({id:123,site_id:'MLM',tags:['normal']},123,false),false);
 for(const args of [[{id:124,site_id:'MLM',tags:['test_user']},123,true],[{id:123,site_id:'MLM',tags:['normal']},123,true],[{id:123,site_id:'MLM',tags:['test_user']},123,false],[{id:123,site_id:'MLB',tags:['test_user']},123,true]]) assert.throws(()=>verifySellerAccount(...args));
 for(const change of [{live_mode:'false'},{refresh_token:''},{expires_in:0}])assert.throws(()=>normalizeOAuthToken({...d,...change}));
});
test('retornos MP y Auth abren la app sin reproducir intro, apertura normal lo conserva',async()=>{
 const {shouldShowLaunchIntro}=await import('../src/paymentReturn.ts');
 assert.equal(shouldShowLaunchIntro('',''),true);
 for (const q of ['?mp_link=connected','?mp_link=invalid_response','?mp_return=1','?code=example']) assert.equal(shouldShowLaunchIntro(q,''),false);
 assert.equal(shouldShowLaunchIntro('','#access_token=example'),false);
});

test('Split rechaza misma cuenta MP de plataforma aunque usuario sea anfitrión',async()=>{
 const {response,saved}=await harness({marketplaceId:'123'});assert.equal(saved,undefined);assert.match(response.headers.get('location'),/mp_link=marketplace_account$/);
});
test('no mezcla cuentas de producción con cobros sandbox',async()=>{
 // Una cuenta real no se puede guardar mientras se ensayan pagos ficticios.
 const {response,saved}=await harness({liveMode:true});assert.equal(saved,undefined);assert.match(response.headers.get('location'),/mp_link=account_environment$/);
});
