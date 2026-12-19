// WORLD 익명 핵심 행동(world_apply_submit): 측정 목록과 송신 꼴이 같은지, 2화 지원서를 처음 낼 때만 한 번 나가는지 본다(그룹 합류 설계 5절, 7절 「계측」).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {WORLD_PAGE,WORLD_ACTIONS,VISIT_ASSET,sendWorldAction,sendFirstApply} from '../experiences/synk-world-app/world-core-action.mjs';
import {적기,지원서내기} from '../experiences/drama/s1/진도기록.mjs';
import 행동목록 from '../tools/사이트방문/핵심행동목록.json' with {type:'json'};

const read=rel=>fs.readFileSync(new URL('../'+rel,import.meta.url),'utf8');
const FORM={action:'https://forms.example/f',record:'entry.1'};
const deps=(over={})=>{const sent=[];return {sent,load:async()=>({FORM,counting:()=>true,pageOf:()=>'/world/',...over}),fetch:async(url,o)=>{sent.push({url,o});},win:{},doc:{},href:'https://synk.im/world/'};};
const store=first=>{let a=first,n=0;return {판:()=>n,읽기:()=>a,쓰기:(p,{판})=>{if(판!==n)return false;a={...a,...p};n++;return true;},get 값(){return a;}};};
const 일화={version:1,dream:'idol',call:'언니',scenes:[{id:'s1e01.wrap',at:1}]};

test('쪽, 행동 이름, 방문 자산이 사이트 측정 도구와 같다',()=>{
 assert.deepEqual(행동목록[WORLD_PAGE],[...WORLD_ACTIONS]);
 assert.ok(read('tools/사이트방문/행동송신.mjs').includes(`import("${VISIT_ASSET}")`));
});

test('행동 하나는 목록의 세 칸만 담아 보내고, 모르는 행동과 세지 않는 자리에서는 보내지 않는다',async()=>{
 const d=deps();assert.equal(await sendWorldAction('world_apply_submit',d),true);
 assert.equal(d.sent.length,1);assert.equal(d.sent[0].url,FORM.action);
 const {o}=d.sent[0];assert.equal(o.credentials,'omit');assert.equal(o.referrerPolicy,'no-referrer');assert.equal(o.mode,'no-cors');assert.equal(o.keepalive,true);
 assert.deepEqual([...o.body.keys()],[FORM.record]);
 assert.deepEqual(JSON.parse(o.body.get(FORM.record)),{판:'action-v1',쪽:'/world/',행동:'world_apply_submit'});
 for(const [name,over,extra] of [['world_other',{},{}],['world_apply_submit',{counting:()=>false},{}],['world_apply_submit',{pageOf:()=>'/'},{}],['world_apply_submit',{},{doc:{prerendering:true}}]]){
  const x={...deps(over),...extra};assert.equal(await sendWorldAction(name,x),false);assert.equal(x.sent.length,0);
 }
 assert.equal(await sendWorldAction('world_apply_submit',{...deps(),load:async()=>{throw Error('offline');}}),false);
 assert.equal(await sendWorldAction('world_apply_submit',{...deps(),fetch:async()=>{throw Error('offline');}}),false);
});

test('지원서는 처음 낼 때 한 번만 보내고, 다시 내거나 거절되면 보내지 않는다',()=>{
 const 보냄=[],send=name=>{보냄.push(name);};
 const s=store(일화);
 assert.equal(sendFirstApply(적기(s,지원서내기,{call:'언니'}),send),true);
 assert.deepEqual(보냄,['world_apply_submit']);
 assert.equal(sendFirstApply(적기(s,지원서내기,{call:'누나'}),send),false);
 assert.equal(s.값.call,'언니');
 assert.equal(sendFirstApply(적기(store(일화),지원서내기,{call:'선배'}),send),false,'팀을 고르지 않은 선배는 낼 수 없다');
 assert.equal(sendFirstApply(적기(store({...일화,scenes:[]}),지원서내기,{call:'언니'}),send),false,'1화를 마치기 전');
 assert.equal(sendFirstApply(null,send),false);
 assert.deepEqual(보냄,['world_apply_submit']);
 // 보내다 실패해도 화면 쪽으로 던지지 않는다
 assert.equal(sendFirstApply(적기(store(일화),지원서내기,{call:'누나'}),async()=>{throw Error('x');}),true);
});

test('3화를 처음 마친 셈(world_ep3_done)도 목록에 있고, 쪽과 행동 이름만 담아 보낸다(장 261217-LIFE-seoul-drama-ep3-play 「재는 값」)',async()=>{
 assert.ok(WORLD_ACTIONS.includes('world_ep3_done'));assert.ok(행동목록[WORLD_PAGE].includes('world_ep3_done'));
 const d=deps();assert.equal(await sendWorldAction('world_ep3_done',d),true);
 assert.deepEqual(JSON.parse(d.sent[0].o.body.get(FORM.record)),{판:'action-v1',쪽:'/world/',행동:'world_ep3_done'});
 // 3화 통로가 보내는 이름이 목록의 것과 같다
 assert.match(read('experiences/synk-world-app/season1-host.mjs'),/done:'world_ep3_done'/);
});

test('4화와 5화를 처음 마친 셈(world_ep4_done, world_ep5_done)도 목록에 있고, 쪽과 행동 이름만 담아 보낸다(장 261219-LIFE-seoul-drama-ep4-5-play 「재는 값」)',async()=>{
 for(const [ep,name] of [['s1e04','world_ep4_done'],['s1e05','world_ep5_done']]){
  assert.ok(WORLD_ACTIONS.includes(name),name);assert.ok(행동목록[WORLD_PAGE].includes(name),name);
  const d=deps();assert.equal(await sendWorldAction(name,d),true,name);
  assert.deepEqual(JSON.parse(d.sent[0].o.body.get(FORM.record)),{판:'action-v1',쪽:'/world/',행동:name});
  // 통로가 그 화의 칸에서 보내는 이름이 목록의 것과 같다(화끼리 뒤바뀌지 않는다)
  assert.match(read('experiences/synk-world-app/season1-host.mjs'),new RegExp(`\\b${ep}:Object\\.freeze\\(\\{[^}]*\\bdone:'${name}'`),name);
 }
});

test('앱 안 실전 모의의 두 셈(world_keep4_full_mock · world_keep4_full_mock_start)도 목록에 있고, 쪽과 행동 이름만 담아 보낸다(장 261217-LIFE-level-in-app-full-mock 「재는 값」)',async()=>{
 for(const action of ['world_keep4_full_mock','world_keep4_full_mock_start']){
  assert.ok(WORLD_ACTIONS.includes(action));assert.ok(행동목록[WORLD_PAGE].includes(action));
  const d=deps();assert.equal(await sendWorldAction(action,d),true);
  assert.deepEqual(JSON.parse(d.sent[0].o.body.get(FORM.record)),{판:'action-v1',쪽:'/world/',행동:action});
 }
 // 끝낸 결과의 셈은 계정 다리가 확인했을 때, 시작의 셈은 시트가 틀의 started를 받았을 때 보낸다
 const shell=read('experiences/synk-world-app/app-shell.mjs'),sheet=read('experiences/synk-world-app/world-full-mock.mjs');
 assert.match(shell,/onCounted:\(\)=>void Promise\.resolve\(sendWorldAction\('world_keep4_full_mock'\)\)/);
 assert.match(sheet,/send\('world_keep4_full_mock_start'\)/);
});

test('지원서 조각의 계측 자리는 처음일 때만 같은 이름을 부른다',()=>{
 assert.match(read('experiences/drama/s1/화면조각/지원서.mjs'),/if \(r\.처음\) 옵션\.계측\?\.\('world_apply_submit'\)/);
});
