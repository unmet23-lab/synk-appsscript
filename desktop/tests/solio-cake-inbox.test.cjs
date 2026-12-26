'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOps}=require('../src/solio-ops-host.cjs');
const {cakeClient,webCards,revenueCard}=require('../src/solio-cake-inbox.cjs');
const canon={industry:'주문제작 케이크 공방',products:'피스타치오 케이크',pricing:'피스타치오 케이크 1호 42,000원'};
const clock=()=>new Date(2026,11,15,11);
const entry={at:clock().getTime(),receipt:'1234567890ABCDEF',date:'2026-12-17',time:'16:00',size:'1호',lettering:'no',flavor:'피스타치오 케이크',amount:1};
const state={ok:true,entries:[entry],revision:'a'.repeat(24),expired:0,link:'x'.repeat(32),until:clock().getTime()+86400000};
test('온라인 문의는 정해진 항목만 받고 금액 합계에 넣지 않는다',()=>{
  const ctx={canon,state:{webRead:true},today:'2026-12-15',nowHHmm:'11:00',webNow:clock().getTime()};
  const list=webCards(ctx,state);
  assert.match(list[1].detail,/42,000원/);assert.ok(!list[1].settlement);
  assert.ok(!list[1].choices.some(v=>['paid','reserved','quoted'].includes(v.id)));
  const cards=row=>webCards(ctx,{...state,entries:[{...entry,...row}]})[1];
  assert.match(cards({size:'',time:''}).draft,/픽업 시각과 크기만/);
  assert.doesNotMatch(cards({size:''}).detail,/42,000/);
  assert.doesNotMatch(cards({lettering:'yes'}).detail,/42,000/);
  assert.match(cards({lettering:'yes'}).detail,/레터링 원함/);
  assert.match(cards({lettering:''}).detail,/레터링 여부 미정/);
  assert.match(cards({lettering:'yes'}).draft,/레터링 문구만/);
  assert.doesNotMatch(cards({lettering:'yes'}).draft,/필요 없으시면/);
  assert.throws(()=>cards({flavor:'오류'}));assert.throws(()=>cards({amount:0}));
  assert.throws(()=>webCards(ctx,{...state,entries:[entry,entry]}));
  assert.doesNotMatch(webCards({...ctx,canon:{...canon,pricing:canon.pricing+';휴무일: 목요일'}},state)[1].detail,/42,000/);
});
test('읽기 전용 조회 시작, 링크 발급, 기한과 개별 완료 단계를 분리하며 손님 원문을 전송하지 않는다',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'cake73-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const calls=[];let data={...state,entries:[],link:'',revision:'new',until:0};
  const cfg={userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:'test-owner'},sessionGeneration:1}),
    readApp:async()=>({plan:{ok:true,canon:{identity:canon}},sites:{items:[]},estimate:{ok:true,data:{
      boxes:[{phase:'complete',id:'mail',label:'test@example.org',checked:169,completedAt:clock().getTime()}],threads:[],watch:{key:'mail',enabled:false}
    }}}),setWatch:()=>{},setupMail:async()=>({can:true}),now:clock,
    cakeInbox:async p=>{calls.push(p);if(p.action==='close')throw Object.assign(Error('changed'),{code:'WEB_STALE'});if(p.action==='open')data=state;if(p.action==='finish')data={...state,entries:[]};return data;}};
  const ops=createOps(cfg);
  const pick=async(s,id,choice)=>{assert.ok(s.ok,s.message);const row=s.data.cards.find(c=>c.id===id);assert.ok(row?.choices.some(x=>x.id===choice),id+' '+choice);
    return ops.run({action:'choose',id,choice,revision:s.data.revision});};
  const start=await ops.snapshot();assert.equal(calls.length,0);
  const watch=start.data.cards.find(c=>c.id==='order-watch');assert.match(watch.detail,/2026/);assert.doesNotMatch(watch.detail,/1970/);
  let s=await pick(start,'web-inbox','read');assert.ok(calls.every(x=>x.action==='read'));
  s=await pick(s,'web-inbox','open');assert.ok(s.ok,s.message);
  const stale=await pick(s,'web-inbox','close');assert.ok(stale.ok);
  assert.match(stale.data.message,/새로고침/);
  assert.equal(calls.filter(x=>x.action==='close').length,1);
  const key='web-order-'+entry.receipt;
  s=await pick(s,key,'mark');assert.ok(!calls.some(x=>x.action==='finish'));
  s=await pick(s,key,'finish');assert.ok(s.ok,s.message);assert.ok(!s.data.cards.some(c=>c.id===key));
  assert.doesNotMatch(JSON.stringify(calls),/피스타치오|@|paid|checkout/);
});
test('단일 계정 접근, 인증 전후 계정 변경, 과도한 응답과 우회 전송 중지',async()=>{
  let exit=false,calls=0;
  const guarded={signal:new AbortController().signal,owner:'owner',guard:()=>{if(exit)throw Error('changed');}};
  const cfg={getAccessToken:async()=>'fake',fetcher:async(url,params)=>{
    calls++;assert.equal(url,'https://workspace.synk.im/api/native/solio/cake-inbox');assert.equal(params.redirect,'error');
    assert.equal(params.headers['X-Solio-Account'],'owner');
    return Response.json(state);
  }};
  assert.deepEqual(await cakeClient(cfg)({action:'read'},guarded),state);
  await assert.rejects(cakeClient({...cfg,getAccessToken:async()=>{exit=true;return 'fake';}})({},guarded),/changed/);
  assert.equal(calls,1);exit=false;
  await assert.rejects(cakeClient({...cfg,fetcher:async()=>new Response(null,{status:409})})({},guarded),{code:'WEB_STALE'});
  await assert.rejects(cakeClient({...cfg,fetcher:async()=>new Response('X'.repeat(65535))})({},guarded));
});
test('원화 거래만 더하고 중복, 미입증, 초과 입금과 다른 통화는 구분한다',()=>{
  const row=(ref,v={})=>({ref,settlement:{paid:14000,total:42000,diff:28000,code:'KRW',known:true,...v}});
  const report=revenueCard([row('safe'),row('dup'),row('dup'),row('foreign',{code:'USD'}),row('unsupported',{known:false}),row('excess',{paid:45000,diff:-3000})]);
  assert.match(report.detail,/14,000원/);assert.match(report.detail,/28,000원/);
});
