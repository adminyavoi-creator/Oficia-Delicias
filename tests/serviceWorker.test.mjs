import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8').replace('__OFICIA_FIREBASE_CONFIG__','{}');
for (const navigation of [true,false]) test(`caché ${navigation?'navegación':'recurso'} clona antes de que se consuma la respuesta`,async()=>{
 const handlers={},tasks=[];let stored;
 const context={self:{location:{origin:'https://oficia.example'},addEventListener:(type,h)=>handlers[type]=h},URL,fetch:async()=>new Response('app-content'),caches:{match:async()=>undefined,open:async()=>{await new Promise(r=>setTimeout(r,10));return {put:async(k,v)=>{stored=await v.text();}};}}};
 vm.runInNewContext(script,context);
 let result;
 handlers.fetch({request:{method:'GET',mode:navigation?'navigate':'cors',url:'https://oficia.example/'+(navigation?'app/':'assets/app.js')},respondWith:p=>result=p,waitUntil:p=>tasks.push(p)});
 assert.equal(await (await result).text(),'app-content');
 await Promise.all(tasks);assert.equal(stored,'app-content');
});
test('la precarga excluye archivos internos ocultos de Vite',()=>{
 const build=readFileSync(new URL('../scripts/build-pwa.mjs',import.meta.url),'utf8');
 assert.match(build,/entry\.name\.startsWith\("\."\)/);
});
