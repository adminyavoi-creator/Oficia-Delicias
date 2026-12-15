import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync('public/oficia-landing.js','utf8').split('const tabs =')[0];
function redirect(search='',hash=''){let value=null;vm.runInNewContext(script,{URLSearchParams,location:{search,hash,replace:v=>{value=v}},navigator:{},window:{addEventListener(){}}});return value;}
test('la portada no intercepta visitas normales y conserva retornos OAuth, recuperación y push',()=>{
 assert.equal(redirect(),null);assert.equal(redirect('?utm_source=google'),null);
 assert.equal(redirect('?code=sample'),'/app/?code=sample');
 assert.equal(redirect('','#access_token=sample&type=recovery'),'/app/#access_token=sample&type=recovery');
 assert.equal(redirect('?oficia_screen=bookings&oficia_bookingId=sample'),'/app/?oficia_screen=bookings&oficia_bookingId=sample');
 assert.equal(redirect('?mp_return=1'),'/app/?mp_return=1');
 assert.equal(redirect('?mp_link=connected'),'/app/?mp_link=connected');
 assert.equal(redirect('?remodelacion=1'),'/app/?remodelacion=1');
});
test('Vercel separa landing y app sin modificar el inicio nativo y conserva identidad PWA',()=>{
 const config=JSON.parse(readFileSync('vercel.json','utf8'));
 assert.equal(config.rewrites.some(r=>r.source==='/'),false);
 assert.equal(config.outputDirectory,'web-dist');
 assert.equal(config.rewrites.find(r=>r.source==='/app/').destination,'/app/index.html');
 assert.equal(config.redirects.find(r=>r.source==='/informacion/').destination,'/');
 const manifest=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
 assert.equal(manifest.id,'/');assert.equal(manifest.start_url,'/app/');
 assert.match(readFileSync('public/sw.js','utf8'),/cacheResponse\(event, url.pathname, response\)/);
});
