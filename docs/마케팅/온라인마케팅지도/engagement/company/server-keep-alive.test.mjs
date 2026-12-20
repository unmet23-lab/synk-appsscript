// 쉬는 연결(12-19): 앱이 4~5초 바쁜 사이 노드 기본(5초)이 다 된 쉬던 연결을 앱이 먼저 끊어, 중계가 그 연결로 보낸 저장 · 로그인이 502로 떨어졌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';

const sleep=ms=>new Promise(done=>setTimeout(done,ms));
test('쉬는 연결은 앞의 중계(2분)보다 오래 열어 두고, 그래도 종료는 늦어지지 않는다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-keep-alive-'));
  let stopped=false;
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  t.after(async()=>{if(!stopped)await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const {port}=await app.start();
  const open=()=>{const socket=net.connect(port,'127.0.0.1'),seen={text:'',closed:false};socket.on('data',chunk=>{seen.text+=chunk;});socket.on('error',()=>{});socket.on('close',()=>{seen.closed=true;});t.after(()=>socket.destroy());return {socket,seen};};
  const until=async(check,ms=10000)=>{const end=Date.now()+ms;while(!check()&&Date.now()<end)await sleep(20);assert.ok(check(),String(check));};
  const ask=`GET /pulse/api/project HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`;
  const idle=open();idle.socket.write(ask);await until(()=>/^HTTP\/1\.1 \d+/.test(idle.seen.text));
  const seconds=Number(/keep-alive: timeout=(\d+)/i.exec(idle.seen.text)?.[1]);
  assert.ok(seconds>120,`중계의 2분보다 길어야 한다(지금 ${seconds}초)`);
  // 종료를 부른 뒤에도 본문을 기다리던 요청은 답을 끝까지 받고, 그 연결은 쉬는 연결로 남지 않고 곧 닫힌다(closeListener의 훑기).
  // 열기만 하고 아무것도 보내지 않은 연결도 종료를 붙잡지 않는다(노드 24는 이것을 쉬는 연결로 치지 않는다). 머리글을 보내던 연결은 끊지 않는다.
  let accepted=0;app.server.on('connection',()=>{accepted++;});const unused=open(),partial=open();partial.socket.write(ask.slice(0,20));await until(()=>accepted===2);await sleep(100);
  let arrived=false;app.server.once('request',()=>{arrived=true;});const busy=open(),payload='{"email":"a@example.com","password":"x"}';
  busy.socket.write(`POST /api/login HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:0\r\nContent-Type: application/json\r\nContent-Length: ${payload.length}\r\n\r\n${payload.slice(0,5)}`);
  await until(()=>arrived);let finished=false;stopped=true;const stopping=app.stop().then(()=>{finished=true;});
  await until(()=>!app.server.listening);await until(()=>idle.seen.closed&&unused.seen.closed,3000);
  assert.equal(unused.seen.text,'');assert.equal(partial.seen.closed,false,'머리글을 보내던 연결은 끊지 않는다');partial.socket.write(ask.slice(20));await until(()=>/^HTTP\/1\.1 \d+/.test(partial.seen.text)&&partial.seen.closed,3000);
  assert.equal(partial.seen.text.split('\r\n')[0],idle.seen.text.split('\r\n')[0],'나눠 보낸 머리글도 한 번에 보낸 것과 같은 답을 받는다(400이 아니다)');assert.doesNotMatch(partial.seen.text,/^HTTP\/1\.1 400 /);
  assert.equal(busy.seen.text,'','아직 답하지 않은 요청');assert.equal(busy.seen.closed,false,'답하던 연결은 끊지 않는다');
  busy.socket.write(payload.slice(5));
  // 기다림에는 끝을 둔다 — 연결을 정리하지 못하면 130초를 기다리지 않고 여기서 걸린다.
  await until(()=>finished&&busy.seen.closed,8000);await stopping;
  const [head,reply='']=busy.seen.text.split('\r\n\r\n');assert.match(head,/^HTTP\/1\.1 401 /,'없는 계정의 로그인');
  assert.equal(Buffer.byteLength(reply),Number(/content-length: (\d+)/i.exec(head)?.[1]),'답의 글을 끝까지 받는다');assert.ok(JSON.parse(reply).error);
});
