import assert from 'node:assert/strict';
const url=process.env.OFICIA_TEST_API_ORIGIN??'http://127.0.0.1:8000/oficia-payments';
assert.ok(new URL(url).hostname==='127.0.0.1'||new URL(url).hostname==='localhost','Solo se permite un servidor de pruebas local.');
const unsigned=await fetch(url+'/webhook?data.id=123&order=00000000-0000-0000-0000-000000000000',{method:'POST'});assert.equal(unsigned.status,401);
const noSession=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'checkout'})});assert.equal(noSession.status,401);
const native=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://localhost'}});assert.equal(native.status,200);assert.equal(native.headers.get('access-control-allow-origin'),'https://localhost');
const evil=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://unknown.example'}});assert.equal(evil.status,403);
const callback=await fetch(url+'/callback');assert.equal(callback.status,200);assert.match(await callback.text(),/No se completó la vinculación/);
console.log('5 comprobaciones HTTP aprobadas: webhook sin firma, sesión ausente, CORS Android, origen ajeno y callback sin autorización.');
