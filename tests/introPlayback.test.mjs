import test from 'node:test';
import assert from 'node:assert/strict';
import {mountIntroPlayback} from '../src/introPlayback.ts';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup({readyState=2,rejectAudio=false,unsupported=false}={}) {
 const events=new Map();let frame,clock=0,id=0,visible=true;
 const timers=new Map();let frames=0,completed=0;
 const player={readyState,currentTime:0,paused:true,muted:false,plays:0,
  addEventListener(event,fn){events.set(event,fn)},removeEventListener(event){events.delete(event)},
  play(){this.plays++;if(unsupported)return Promise.reject({name:'NotSupportedError'});if(rejectAudio&&!this.muted)return Promise.reject({name:'NotAllowedError'});this.paused=false;events.get('playing')?.();return Promise.resolve();},
  pause(){this.paused=true},requestVideoFrameCallback(fn){frame=fn;return 1},cancelVideoFrameCallback(){frame=undefined},
 };
 const controller=mountIntroPlayback(player,()=>frames++,()=>completed++,{now:()=>clock,schedule:(fn,delay)=>{timers.set(++id,{fn,at:clock+delay});return id},cancel:id=>timers.delete(id),isVisible:()=>visible});
 return {player,controller,emit:event=>events.get(event)?.(),decode:()=>frame?.(),frames:()=>frames,completed:()=>completed,hide:()=>visible=false,show:()=>{visible=true;controller.resume()},advance(ms){const until=clock+ms;while(true){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>until)break;clock=next[1].at;timers.delete(next[0]);next[1].fn();}clock=until;}};
}
test('espera datos y un fotograma decodificado antes de revelar el video',async()=>{
 const s=setup({readyState:0});assert.equal(s.player.plays,0);assert.equal(s.frames(),0);
 s.player.readyState=2;s.emit('canplay');await flush();assert.equal(s.player.plays,1);assert.equal(s.frames(),0);
 s.decode();assert.equal(s.frames(),1);s.emit('ended');s.emit('ended');assert.equal(s.completed(),1);s.controller.dispose();
});
test('autoplay bloqueado reintenta sin audio automáticamente, sin interrumpir el intro',async()=>{
 const s=setup({rejectAudio:true});await flush();assert.equal(s.player.plays,2);assert.equal(s.player.muted,true);assert.equal(s.completed(),0);s.decode();assert.equal(s.frames(),1);s.controller.dispose();
});
test('un fallo de codec deja continuar a la app una sola vez',async()=>{
 const s=setup({unsupported:true});await flush();assert.equal(s.completed(),1);s.emit('error');assert.equal(s.completed(),1);s.controller.dispose();
});
test('la reproducción avanza completa y no vence por duración acumulada',async()=>{
 const s=setup();await flush();s.decode();for(let i=1;i<=6;i++){s.player.currentTime=i;s.emit('timeupdate');s.advance(1000);}assert.equal(s.completed(),0);s.emit('ended');assert.equal(s.completed(),1);s.controller.dispose();
});
test('una carga detenida no bloquea el acceso y el segundo plano no consume el plazo',async()=>{
 const s=setup({readyState:0});s.hide();s.advance(30000);assert.equal(s.completed(),0);s.show();s.advance(7000);assert.equal(s.completed(),0);s.advance(1000);assert.equal(s.completed(),1);s.controller.dispose();
});
test('desmontar cancela cuadros y evita callbacks tardíos',async()=>{
 const s=setup();await flush();s.controller.dispose();s.decode();s.advance(20000);assert.equal(s.frames(),0);assert.equal(s.completed(),0);assert.equal(s.player.paused,true);
});
