'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { siteVisitsWithOutcomes, normalizedFunnel, googleAiReport } = require('../src/site-visit-outcomes.cjs');
const { workspaceScopeOf, workspaceAppPartition } = require('../src/workspace-app.cjs');

const time = Date.parse('2026-11-30T00:01:00+09:00');
const start = '2026-11-01', end = '2026-11-30';
const row = { 채널: '경로 미확인', 문의: 3, 상담: 1, 계약: null, 상담미확인: 2, 계약미확인: 3 };
const packet = () => ({ 상태: '됨', 기준: '접수일', 시작: start, 끝: end, 확인시각: new Date(time).toISOString(), 채널별: [row],
  양식상태:'됨', 양식수집시각:new Date(time).toISOString(), 직접접수연결:true, 직접접수보관일:90, 집계범위:'전체', 일부원천:false,
  직접접수기간:'전체', 직접접수보존경계일:'2026-09-01' });
const account = { signedIn:true, status:'signed-in', sessionGeneration:1, account:{synk_user_id:'test_user_012'} };
const allowed = () => ({ok:true,available:true,summary:{검색:{구글:{상태:'됨'}}}});
const fixture = (fetch,opts={}) => ({
  visits: { snapshot: allowed, file:null, ...opts.visits }, getAccount: () => account, now: () => time,
  session: { fromPartition(partition) {assert.equal(partition,workspaceAppPartition(workspaceScopeOf(account)));return {fetch};} },
  ...opts
});

test('uses the viewer Workspace session and an exact Korea calendar window without exposing underlying records',async()=>{
  const data=packet();
  data.고객목록=['never pass'];data.채널별=[{...row,email:'not-for-renderer'}];
  const got=await siteVisitsWithOutcomes(fixture(async(url,init)=>{
    assert.equal(url,'https://workspace.synk.im/api/website-inquiries/funnel?start=2026-11-01&end=2026-11-30');
    assert.equal(init.headers['X-SYNK-Expected-Account'],account.account.synk_user_id);assert.equal(init.credentials,'include');assert.equal(init.redirect,'error');return Response.json(data);
  }));
  assert.equal(got.summary.영업.상태,'됨');
  assert.equal(got.summary.영업.채널별[0].계약,null);
  assert.doesNotMatch(JSON.stringify(got),/never pass|not-for-renderer/);
});
test('a 403, a missing release, and malformed aggregates do not become zeroes',async()=>{
  for(const [response,state] of [[new Response('',{status:403}),'권한 필요'],[new Response('',{status:404}),'미연결'],[Response.json({...packet(),채널별:{}}),'못 읽음']]){
    const got=await siteVisitsWithOutcomes(fixture(async()=>response));assert.deepEqual(got.summary.영업,{상태:state});
  }
  for(const changes of [{채널:'free text'},{계약:4},{문의:-1},{계약:0.5},{상담미확인:-1}]){
    assert.throws(()=>normalizedFunnel({...packet(),채널별:[{...row,...changes}]},start,end));
  }
  assert.throws(()=>normalizedFunnel({...packet(),채널별:[row,row]},start,end));
});
test('unlisted viewer makes no request; account switches and revocations during a response hide the result',async()=>{
  const hidden={ok:true,available:false};
  let requests=0,reads=0;
  const fake=async()=>{requests++;return Response.json(packet());};
  assert.deepEqual(await siteVisitsWithOutcomes(fixture(fake,{visits:{snapshot:()=>hidden}})),hidden);
  assert.equal(requests,0);
  assert.deepEqual(await siteVisitsWithOutcomes(fixture(fake,{getAccount:()=>++reads===1?account:{...account,sessionGeneration:2}})),hidden);
  reads=0;
  assert.deepEqual(await siteVisitsWithOutcomes(fixture(fake,{visits:{snapshot:()=>++reads===1?allowed():hidden}})),hidden);
});
test('Google AI report accepts bounded aggregate fields and dates only',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-site-ai-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const f=path.join(dir,'google-ai-search.json');
  const base={속성:'https://synk.im/',시작:'2026-11-01',끝:'2026-11-28',확인일:'2026-11-30',노출:81};
  fs.writeFileSync(f,JSON.stringify({...base,raw:'omit'}));assert.deepEqual(googleAiReport(dir),{시작:base.시작,끝:base.끝,확인일:base.확인일,노출:81});
  for(const change of [{끝:'2026-11-31'},{속성:'https://example.org'},{노출:null},{확인일:'2026-11-20'}]){
    fs.writeFileSync(f,JSON.stringify({...base,...change}));assert.equal(googleAiReport(dir),null);
  }
});
test('failed or expired Workspace sessions preserve local visit measurements', async () => {
  for (const [read, expected] of [
    [async () => new Response('', {status:401}), '권한 필요'],
    [async () => new Response('', {status:501}), '미연결'],
    [async () => Response.json({상태:'미연결'}), '미연결'],
    [async () => new Response('login'), '못 읽음'],
    [async () => Response.json({...packet(), 시작:end}), '못 읽음'],
    [async () => Response.json({extra:'x'.repeat(32768)}), '못 읽음'],
    [async () => {throw new Error('redirect or timeout');}, '못 읽음']
  ]) {
    const result = await siteVisitsWithOutcomes(fixture(read));
    assert.deepEqual(result.summary.영업, {상태:expected});
    assert.equal(result.summary.검색.구글.상태, '됨');
  }
  const broken = fixture(null,{session:{fromPartition(){throw Error('no partition');}}});
  assert.equal((await siteVisitsWithOutcomes(broken)).summary.영업.상태,'못 읽음');
  const signedOut = fixture(null,{getAccount:()=>({...account,signedIn:false})});
  assert.equal((await siteVisitsWithOutcomes(signedOut)).available,false);
  const empty = {...row,문의:0,상담:null,계약:null,상담미확인:0,계약미확인:0};
  assert.equal(normalizedFunnel({...packet(),채널별:[empty]},start,end).채널별[0].상담,null);
});

test('returns the actual period coverage and rejects a corrupt coverage boundary', async () => {
  const partial = {...packet(), 양식상태:'못 읽음', 집계범위:'일부', 일부원천:true};
  const result = await siteVisitsWithOutcomes(fixture(async()=>Response.json(partial)));
  assert.equal(result.summary.영업.집계범위,'일부');
  assert.equal(result.summary.영업.직접접수기간,'전체');
  assert.throws(()=>normalizedFunnel({...partial,직접접수보존경계일:'2026-09-31'},start,end));
  assert.throws(()=>normalizedFunnel({...partial,집계범위:'확인 불가'},start,end));
});

test('validates optional pending purpose counts without inventing historical values', () => {
  assert.equal(Object.hasOwn(normalizedFunnel(packet(), start, end), '용도확인대기'), false);
  for (const value of [0, 2]) {
    const result = normalizedFunnel({...packet(), 용도확인대기: value}, start, end);
    assert.equal(result.용도확인대기, value);
    assert.deepEqual(result.채널별, [row]);
  }
  for (const value of [-1, 0.5, '1', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => normalizedFunnel({...packet(), 용도확인대기: value}, start, end), /INVALID_PENDING/);
  }
});
