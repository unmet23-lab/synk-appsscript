'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { 줄돌리기, 상태읽기, 줄상태파일 } = require('../tools/수집서버/lib/줄.mjs');
const { 묶음쓰기, 우선묶음, 임박일 } = require('../tools/수집서버/lib/판정.mjs');
const { 판정지연확인 } = require('../tools/수집서버/lib/선별.mjs');
const { 답검증 } = require('../tools/수집서버/lib/예비판정.mjs');
const { 서울에서, 분, iso } = require('../tools/수집서버/lib/바탕.mjs');
const { 목록읽기 } = require('../tools/수집서버/lib/목록.mjs');
const 답 = (id, verdict = 'pass') => ({ id, verdict, reason: '맞음', dupOf: null });
test('만료 직전의 부분 답은 확정하지 않고 남은 조각까지 그록이 처음부터 다시 검토한다', t => {
  const { 뿌리 } = 준비(t);
  const { 맡기기, 수신 } = require('../tools/수집서버/lib/예비판정.mjs');
  const { 묶음읽기 } = require('../tools/수집서버/lib/판정.mjs');
  const start = 서울에서('2026-12-22', '00:00');
  const cards = Array.from({ length: 9 }, (_, i) => ({ id: 'item-' + i, title: '공고 ' + i }));
  const batchId = 묶음쓰기(뿌리, { section: 'contest', criteria: '조건', cards, live: [], cases: [], now: start - 5000 });
  for (const after of [false, true]) {
    const s = { judge: {} };
    const peer = lane => ({ lane, state: 'idle', judge: {} });
    맡기기(s, 묶음읽기(뿌리, batchId), start - 5000, peer);
    const q = s.judge.request;
    assert.equal(q.lane, 'muse');
    const first = q.input.cards.map(c => c.id);
    const reply = { nonce: q.nonce, batchId, at: iso(start - 2000), results: first.map(id => 답(id)) };
    assert.equal(수신(s, 뿌리, after ? start : start - 1000, lane =>
      lane === 'muse' ? { ...peer(lane), judge: { reply } } : peer(lane)).status, 'waiting');
    const next = s.judge.request;
    assert.equal(next.lane, after ? 'grok' : 'muse');
    assert.deepEqual(next.input.cards.map(c => c.id), after ? first : cards.slice(first.length).map(c => c.id));
    assert.equal(next.parts.length, after ? 0 : 1);
  }
});

function 준비(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'judge-'));
  fs.mkdirSync(path.join(뿌리, 'state'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  for (const name of ['.codex-bake2', 'accounts/muse1/muse']) {
    fs.mkdirSync(path.join(뿌리, name), { recursive: true });
    fs.writeFileSync(path.join(뿌리, name, 'auth.json'), '{}');
  }
  let now = 서울에서('2026-12-16', '12:00');
  const 설정 = { gpt: { accounts: ['bake2'], protectedAccounts: ['bake1'] }, muse: { accounts: ['muse1'] } };
  function 돌기(lane, overrides = {}) {
    return 줄돌리기(lane, { 설정, 뿌리, 홈: 뿌리, 목록: [], 지금: () => now,
      몫읽기: async () => lane === 'gpt' ? null : { weeklyUsedPct: 10, windowUsedPct: 0 },
      그록부르기: async () => ({ 됨: true, 답: { results: [답('a')] } }),
      무스부르기: async () => ({ 됨: true, 답: { results: [답('a')] } }), ...overrides });
  }
  function 추가(id = 'a', section = 'contest', deadline = null) {
    return 묶음쓰기(뿌리, { section, criteria: '조건', cards: [{ id, title: id, deadline }], live: [], cases: [], now });
  }
  const 상태 = (lane = 'gpt') => 상태읽기(뿌리, lane);
  const 적기 = (lane, s) => fs.writeFileSync(줄상태파일(뿌리, lane), JSON.stringify(s));
  return { 뿌리, 추가, 돌기, 상태, 적기, 지금: () => now, 후: m => { now += m * 분; } };
}

test('20건을 작게 나눠 중복 참조는 보존하고 마지막에 한 번만 쓴다',async t=>{
  const p=준비(t),ids=Array.from({length:20},(_,i)=>'a01012345678b'+i);
  묶음쓰기(p.뿌리,{section:'content',criteria:'조건',cases:[],now:p.지금(),
    cards:ids.map((id,i)=>({id,title:i===19?'공고0':i===1?'제외 대상':'공고'+i,organizer:'기관'})),live:[{id:'known'}]});
  await p.돌기('gpt');
  const nonces=new Set();
  for(const [count,live] of [[7,1],[7,7],[6,14]]){
    const q=p.상태().judge.request;
    assert.ok(!nonces.has(q.nonce));nonces.add(q.nonce);
    assert.equal(q.input.cards.length,count);assert.equal(q.input.live.length,live);
    assert.ok(!q.input.live.some(x=>x.id==='ref-2'||x.id==='ref-20'));
    assert.ok(!JSON.stringify(q).includes('01012345678'));
    const results=q.input.cards.map(c=>{
      const match=q.input.live.find(x=>x.organizer===c.organizer&&x.title===c.title);
      return match?{...답(c.id,'filtered'),dupOf:match.id}:c.title==='제외 대상'?답(c.id,'filtered'):답(c.id);
    });
    await p.돌기('muse',{무스부르기:async()=>({됨:true,답:{results}})});
    const r=await p.돌기('gpt');
    if(count===7){
      assert.equal(r.한일,'judge-wait');
      assert.equal(p.상태().judge.answered.length,0);
      assert.equal(p.상태().judge.history.filter(x=>x.result==='ok').length,0);
    }else assert.equal(r.judged,20);
  }
  const dir=path.join(p.뿌리,'inbox/gpt');
  assert.equal(fs.readdirSync(dir).length,1);
  const body=JSON.parse(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0])));
  assert.deepEqual(body.results.map(x=>x.id),ids);assert.equal(body.results[19].dupOf,ids[0]);
  assert.equal(body.results[0].verdict,'pass');assert.equal(body.results[19].verdict,'filtered');
});

test('GPT가 파일을 다시 읽을 때도 앞 조각과 상호 참조를 대조하며 유효한 중복만 쓴다',async t=>{
  for(const mode of ['통과','변조','순환','미판정']){
    const p=준비(t);
    묶음쓰기(p.뿌리,{section:'content',criteria:'조건',cases:[],now:p.지금(),
      cards:Array.from({length:9},(_,i)=>({id:'x'+i,title:'공고'})),live:[]});
    await p.돌기('gpt');
    function reply(results){
      const s=p.상태('muse'),{batchId,nonce}=p.상태().judge.request;
      s.judge.reply={batchId,nonce,at:iso(p.지금()),code:null,results};
      p.적기('muse',s);
    }
    const first=[0,1,2,3,4].map(i=>답('x'+i));
    if(mode==='미판정')first[0]={...답('x0','filtered'),dupOf:'x8'};
    if(mode==='순환'){
      first[0]={...답('x0','filtered'),dupOf:'x1'};
      first[1]={...답('x1','filtered'),dupOf:'x0'};
    }
    reply(first);
    const next=await p.돌기('gpt');
    if(['순환','미판정'].includes(mode)){assert.equal(next.provider,'grok');continue;}
    assert.equal(next.provider,'muse');
    if(mode==='변조'){
      const g=p.상태();g.judge.request.parts[0][0].id='x8';p.적기('gpt',g);
    }
    reply([답('x5'),답('x6'),답('x7'),{...답('x8','filtered'),dupOf:'x0'}]);
    const r=await p.돌기('gpt');
    if(mode==='변조')assert.equal(r.provider,'grok');
    else assert.equal(r.judged,9);
  }
});

test('중간 답에 앞 조각의 번호가 섞이면 다음 담당에게 처음부터 맡기고 이전 부분 답을 폐기한다',async t=>{
  const p=준비(t);
  묶음쓰기(p.뿌리,{section:'content',criteria:'조건',cases:[],now:p.지금(),
    cards:Array.from({length:10},(_,i)=>({id:'x'+i,title:'공고'})),live:[]});
  await p.돌기('gpt');
  const results=p.상태().judge.request.input.cards.map(x=>답(x.id));
  const run=()=>p.돌기('muse',{무스부르기:async()=>({됨:true,답:{results}})});
  await run();await p.돌기('gpt');
  assert.equal(p.상태().judge.request.parts.length,1);
  assert.equal((await run()).code,'BAD_OUTPUT');
  assert.equal((await p.돌기('gpt')).provider,'grok');
  const q=p.상태().judge.request;
  assert.deepEqual(q.parts,[]);assert.equal(q.input.cards[0].id,'x0');
});

test('전화번호 모양이 겹치는 카드 두 개와 살아 있는 중복 참조를 답 순서와 무관하게 복원한다', async t => {
  const p = 준비(t);
  // 실사용 연락처 없이 순번으로 마스킹과 충돌하는 가상 카드 번호를 만든다.
  const ids = [1,2,3].map(n => 'a010'+String(n).padStart(8,'0')+'b'.repeat(20));
  묶음쓰기(p.뿌리, { section:'content', criteria:'조건', cases:[], now:p.지금(),
    cards:ids.slice(0,2).map((id,i)=>({id,title:'문의 010-1234-5678 '+i})),live:[{id:ids[2]}] });
  await p.돌기('gpt');
  const {input} = p.상태().judge.request;
  assert.deepEqual(input.cards.map(c=>c.id), ['ref-1','ref-2']);
  assert.equal(input.live[0].id,'ref-3');
  assert.ok(!JSON.stringify(input).includes('010'));
  const bad = await p.돌기('muse',{무스부르기:async()=>({됨:true,답:{results:[답(ids[0]),답('ref-2')]}})});
  assert.equal(bad.code,'BAD_OUTPUT');
  assert.equal((await p.돌기('gpt')).provider,'grok');
  const results = [{...답('ref-2','filtered'),dupOf:'ref-3'},답('ref-1')];
  await p.돌기('grok',{그록부르기:async()=>({됨:true,답:{results}})});
  assert.equal((await p.돌기('gpt')).judged,2);
  const dir=path.join(p.뿌리,'inbox/gpt');
  const body=JSON.parse(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0])));
  assert.deepEqual(body.results.map(r=>[r.id,r.dupOf]),[[ids[1],ids[2]],[ids[0],null]]);
});

test('대체 응답 파일이 잘못된 원본 번호나 없는 중복 참조를 담아도 최종 단계에서 거절한다', async t => {
  for (const wrong of ['id','dupOf']) {
    const p=준비(t), id='a010'+'0'.repeat(7)+'1'+'b'.repeat(20);
    const batchId=p.추가(id);
    await p.돌기('gpt');
    const q=p.상태().judge.request;
    const s=p.상태(q.lane);
    s.judge.reply={nonce:q.nonce,batchId,at:iso(p.지금()),code:null,
      results:[{...답('ref-1'),[wrong]:wrong==='id'?id:'ref-9'}]};
    p.적기(q.lane,s);
    assert.equal((await p.돌기('gpt')).provider,'grok');
    assert.deepEqual(p.상태().judge.answered,[]);
  }
});

test('한도 조회 실패 → Muse 단독 인계 → GPT 줄만 결과를 쓰고 다른 줄은 같은 묶음을 다시 부르지 않는다', async t => {
  const p = 준비(t); const id = p.추가();
  assert.equal((await p.돌기('gpt')).provider, 'muse');
  assert.equal((await p.돌기('grok')).한일, 'none');
  assert.equal((await p.돌기('muse')).judged, 1);
  assert.equal((await p.돌기('muse')).한일, 'none');
  assert.equal((await p.돌기('gpt')).model, 'Muse');
  assert.deepEqual(p.상태().judge.answered, [id]);
  assert.equal((await p.돌기('gpt')).한일, 'none');
  const dir = path.join(p.뿌리, 'inbox/gpt');
  assert.equal(fs.readdirSync(dir).length, 1);
  const body = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0])));
  assert.deepEqual([body.model, body.section, body.batchId], ['Muse', 'contest', id]);
});

test('Muse의 부분 응답 거절, Grok 대행, 지난 요청 번호나 바뀐 카드 무시', async t => {
  const p = 준비(t); const batchId = p.추가();
  await p.돌기('gpt');
  const bad = await p.돌기('muse', { 무스부르기: async () => ({ 됨: true, 답: { results: [] } }) });
  assert.equal(bad.code, 'BAD_OUTPUT');
  assert.equal((await p.돌기('gpt')).provider, 'grok');
  const s = p.상태('grok');
  s.judge.reply = { batchId, nonce: 'other', results: [답('a')], at: iso(p.지금()) };
  p.적기('grok', s);
  assert.equal((await p.돌기('gpt')).한일, 'judge-wait');
  assert.equal((await p.돌기('grok')).judged, 1);
  assert.equal((await p.돌기('gpt')).model, 'Grok');
  const id2 = p.추가('b');
  await p.돌기('gpt');
  const file = path.join(p.뿌리, 'judge/pending', id2 + '.json');
  const batch = JSON.parse(fs.readFileSync(file)); batch.cards[0].title = '변경';
  fs.writeFileSync(file, JSON.stringify(batch));
  // 예비 줄은 격리된 묶음 원본을 보지 않는다. 최종 반영 직전에 GPT 줄에서 변경을 거절한다.
  await p.돌기('grok', { 그록부르기: async () => ({ 됨: true, 답: { results: [답('b')] } }) });
  await p.돌기('gpt');
  assert.deepEqual(p.상태().judge.answered, [batchId]);
});

test('대체 담당은 판정 폴더 없이 한 묶음만 읽고, 원래 GPT 오류도 이력에 남는다', async t => {
  const p = 준비(t);
  const id = 묶음쓰기(p.뿌리, { section: 'contest', criteria: '조건', cards: [{ id: 'a', title: '자료' }],
    live: [], cases: [{ title: '이전', note: '개인 메모' }], now: p.지금() });
  const result = await p.돌기('gpt', { 몫읽기: async () => ({ weeklyUsedPct: 4 }),
    GPT부르기: async () => ({ 됨: false, code: 'TIMEOUT' }) });
  assert.equal(result.provider, 'muse');
  const s = p.상태();
  assert.equal(s.judge.history.at(-1).code, 'TIMEOUT');
  assert.ok(!JSON.stringify(s.judge.request).includes('개인 메모'));
  const dir = path.join(p.뿌리, 'judge');
  fs.renameSync(dir, dir + '-private');
  try { assert.equal((await p.돌기('muse')).judged, 1); }
  finally { fs.renameSync(dir + '-private', dir); }
  assert.equal((await p.돌기('gpt')).batchId, id);
  assert.deepEqual(p.상태().judge.history.map(h => h.result), ['failed', 'ok']);
});

test('이미 확정된 중복은 다시 묻지 않고 Muse에서 Grok으로 넘어가도 그 결과를 보존한다', async t => {
  const p = 준비(t);
  const card = { id: 'a', title: '같은 자료', url: 'https://example.com/notice/12345' };
  묶음쓰기(p.뿌리, { section: 'contest', criteria: '조건', cards: [card, { ...card, id: 'b' }],
    live: [], cases: [], now: p.지금() });
  await p.돌기('gpt');
  assert.deepEqual(p.상태().judge.request.input.cards.map(c => c.id), ['a']);
  await p.돌기('muse', { 무스부르기: async () => ({ 됨: false, code: 'TIMEOUT' }) });
  assert.equal((await p.돌기('gpt')).provider, 'grok');
  assert.deepEqual(p.상태().judge.request.input.cards.map(c => c.id), ['a']);
  await p.돌기('grok');
  assert.equal((await p.돌기('gpt')).judged, 2);
  const dir = path.join(p.뿌리, 'inbox/gpt');
  const { results } = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0])));
  assert.deepEqual(results.map(r => [r.id, r.verdict, r.by]), [['b', 'filtered', 'L0'], ['a', 'pass', undefined]]);
});

test('늦게 깬 담당은 일찍 교체하고, 진행 중인 담당은 기한까지 기다리되 넘긴 답을 시간 초과로 적는다', async t => {
  const p = 준비(t); p.추가();
  await p.돌기('gpt'); p.후(6);
  assert.equal((await p.돌기('muse')).한일, 'none');
  assert.equal((await p.돌기('gpt')).provider, 'grok');
  const r = await p.돌기('grok', { 그록부르기: async () => {
    p.후(6);
    assert.equal((await p.돌기('gpt')).provider, 'grok');
    p.후(5);
    return { 됨: true, 답: { results: [답('a')] } };
  } });
  assert.equal(r.code, 'TIMEOUT');
  await p.돌기('gpt');
  assert.equal(p.상태().judge.answered.length, 0);
});

test('인계 중 보호 계정만 남으면 답을 쓰지 않고 설정 오류를 기록한다', async t => {
  const p = 준비(t); p.추가();
  await p.돌기('gpt'); await p.돌기('muse');
  const 설정 = { gpt: { accounts: ['bake1'], protectedAccounts: ['bake1'] } };
  assert.equal((await p.돌기('gpt', { 설정 })).code, 'CONFIG_INVALID');
  const s = p.상태();
  assert.equal(s.judge.request, undefined);
  assert.equal(s.judge.answered.length, 0);
  assert.equal(s.alerts.at(-1).code, 'CONFIG_INVALID');
});

test('두 대체 줄 모두 시간 초과면 원본을 보존하고 대기 후 정상 GPT로 복귀한다', async t => {
  const p = 준비(t); const id = p.추가();
  await p.돌기('gpt'); p.후(11);
  assert.equal((await p.돌기('gpt')).provider, 'grok');
  p.후(11); await p.돌기('gpt');
  assert.equal(p.상태().judge.request, undefined);
  assert.equal(p.상태().alerts.filter(a => a.code === 'JUDGE_UNAVAILABLE').length, 1);
  assert.equal((await p.돌기('gpt')).한일, 'none');
  p.후(31);
  const actual = await p.돌기('gpt', { 몫읽기: async () => ({ weeklyUsedPct: 8 }),
    GPT부르기: async () => ({ 됨: true, 답: { results: [답('a')] } }) });
  assert.deepEqual([actual.batchId, actual.judged], [id, 1]);
});

test('로그인이 풀려 멈춘 GPT도 인계한다. 보호 계정만 있는 잘못된 설정은 중단한다', async t => {
  const p = 준비(t); p.추가();
  assert.equal((await p.돌기('gpt', { 설정: { gpt: { accounts: ['bake1'], protectedAccounts: ['bake1'] } } })).code, 'CONFIG_INVALID');
  assert.equal(p.상태().judge.request, undefined);
  const s = p.상태(); s.stopReason = 'LOGIN_EXPIRED'; p.적기('gpt', s);
  assert.equal((await p.돌기('gpt')).provider, 'muse');
  await p.돌기('muse'); await p.돌기('gpt');
  assert.equal(p.상태().stopReason, 'LOGIN_EXPIRED');
  assert.equal(p.상태().judge.history.at(-1).model, 'Muse');
});

test('수집 한도로 쉬던 중 마지막 로그인이 풀리면 실제 중단 원인을 갱신하고 예비 선별을 계속한다', async t => {
  for (const before of [true, false]) {
    const p = 준비(t); p.추가();
    const s = p.상태();
    Object.assign(s, { state: 'stopped', stopReason: 'QUOTA', since: iso(p.지금()), resumeAt: iso(p.지금() + 60 * 분) });
    if (before) s.quota.accounts.bake2 = { login: false };
    p.적기('gpt', s);
    let calls = 0;
    const r = await p.돌기('gpt', { 몫읽기: async () => ({ weeklyUsedPct: 96 }),
      GPT부르기: async () => { calls++; return { 됨: false, code: 'LOGIN_EXPIRED' }; } });
    assert.equal(calls, before ? 0 : 1);
    assert.equal(r.provider, 'muse');
    assert.equal(p.상태().stopReason, 'LOGIN_EXPIRED');
    assert.equal(p.상태().resumeAt, null);
    await p.돌기('muse');
    assert.equal((await p.돌기('gpt')).model, 'Muse');
    assert.equal(p.상태().stopReason, 'LOGIN_EXPIRED');
  }
});

test('서울 날짜 기준 오늘부터 이틀 뒤까지만 우선하고 밀린 수집에도 차례를 준다', async t => {
  const p = 준비(t);
  const 목록 = 목록읽기().filter(j => j.id === 'contest-gpt');
  const old = p.추가('old', 'info'); p.후(2);
  const next = p.추가('soon', 'contest', '2026-12-18');
  const first = p.추가('now', 'contest', '2026-12-17');
  assert.equal(우선묶음(p.뿌리, [old, next, first], p.지금()).batchId, first);
  assert.equal(임박일({ deadline: '2026-12-15' }, p.지금()), '');
  assert.equal(임박일({ deadline: '2026-12-19' }, p.지금()), '');
  const s = p.상태(); s.runs['contest-gpt'] = { lastSlot: '2026-12-15T01:30:00Z' }; p.적기('gpt', s);
  const run = () => p.돌기('gpt', { 목록, 몫읽기: async () => ({ weeklyUsedPct: 10 }),
    GPT부르기: async ({ 판정 }) => ({ 됨: true, 답: 판정 ? { results: [답('now')] } : { report: '결과 없음', cards: [], unavailable: [] } }) });
  assert.equal((await run()).batchId, first);
  assert.equal((await run()).job, 'contest-gpt');
});

test('배치 중복, 누락, 모르는 id와 잘못된 중복 대상은 거절한다', () => {
  const b = { cards: [{ id: 'a' }, { id: 'b' }] };
  for (const r of [[], [답('a')], [답('a'), 답('a')], [답('a'), 답('x')], [답('a'), { ...답('b'), dupOf: 'x' }]]) {
    assert.equal(답검증(b, { results: r }), null);
  }
});

test('Muse를 쓸 수 없으면 바로 Grok이 잇고, GPT 복귀 뒤 이전 답은 다시 쓰지 않는다', async t => {
  const p = 준비(t);
  await p.돌기('muse');
  const s = p.상태('muse');
  Object.assign(s, { state: 'stopped', stopReason: 'LOGIN_EXPIRED', since: iso(p.지금()) });
  p.적기('muse', s);
  p.추가();
  assert.equal((await p.돌기('gpt', { 몫읽기: async () => ({ weeklyUsedPct: 100, reached: true }) })).provider, 'grok');
  let calls = 0;
  const result = await p.돌기('grok', { 그록부르기: async opts => {
    calls++;
    return { 됨: true, 답: opts.판정용 && opts.스키마?.properties?.results ? { results: [답('a')] } : null };
  } });
  assert.deepEqual([calls, result.judged], [1, 1]);
  assert.equal((await p.돌기('gpt')).model, 'Grok');
  p.추가('b');
  const restored = await p.돌기('gpt', { 몫읽기: async () => ({ weeklyUsedPct: 24 }),
    GPT부르기: async () => ({ 됨: true, 답: { results: [답('b')] } }) });
  assert.equal(restored.result, 'ok');
  assert.equal(p.상태().judge.history.at(-1).account, 'bake2');
});

test('Muse 예비 선별에서 한 계정이 막혀도 정규 수집은 다른 계정을 쓴다', async t => {
  for (const code of ['LOGIN_EXPIRED', 'QUOTA']) {
    const p = 준비(t); p.추가();
    const 설정 = { gpt: { accounts: ['bake2'] }, muse: { accounts: ['muse1', 'muse2'] } };
    for (const name of 설정.muse.accounts) {
      const dir = path.join(p.뿌리, 'accounts', name, 'muse');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'auth.json'), '{}');
      fs.utimesSync(path.join(dir, 'auth.json'), 1, 1);
    }
    await p.돌기('gpt', { 설정 });
    const r = await p.돌기('muse', { 설정, 무스부르기: async () => ({ 됨: false, code }) });
    assert.equal(r.code, code);
    const s = p.상태('muse');
    assert.equal(s.state, 'idle');
    assert.equal(s.quota.accounts.muse1.blockedAt, p.지금());
    const 목록 = 목록읽기().filter(j => j.id === 'benchmark-product-muse');
    s.runs['benchmark-product-muse'] = { lastSlot: '2026-12-15T01:00:00Z' };
    p.적기('muse', s);
    let 사용;
    const normal = await p.돌기('muse', { 설정, 목록, 무스부르기: async opts => {
      사용 = opts.계정자리;
      return { 됨: true, 답: { report: '없음', cards: [], unavailable: [] } };
    } });
    assert.equal(normal.job, 'benchmark-product-muse');
    assert.match(사용, /muse2/);
  }
});

test('판정은 검색을 끄고 일반 수집은 검색을 그대로 둔다', () => {
  const grok = require('../tools/수집서버/lib/부르기grok.mjs');
  const muse = require('../tools/수집서버/lib/부르기muse.mjs');
  assert.ok(grok.인자({ 판정용: true }).includes('WebSearch'));
  assert.ok(!grok.인자({}).includes('WebSearch'));
  assert.ok(muse.인자({ 판정용: true }).includes('run.toolset=[]'));
  assert.ok(muse.인자({}).includes(muse.도구묶음));
});

test('지연 감지는 대기량과 무관하고 같은 장애를 한 번만 올린다. 해소 뒤 재발하면 다시 알린다', () => {
  const start = 서울에서('2026-12-16', '23:45');
  const s = { alerts: [] }, c = { section: 'contest', deadline: '2026-12-17', screen: { status: 'pending', at: iso(start) } };
  const tick = (n, cards = [c]) => 판정지연확인(s, start + n * 분, cards);
  tick(14); assert.equal(s.alerts.length, 0);
  tick(15); tick(150); assert.equal(s.alerts.length, 1);
  assert.equal(s.alerts[0].at, iso(start + 15 * 분));
  tick(151, []); assert.equal(s.alerts.length, 0);
  c.section = 'info'; c.screen.at = iso(start + 152 * 분);
  tick(181); assert.equal(s.alerts.length, 0);
  tick(182); assert.equal(s.alerts[0].code, 'JUDGE_DELAYED');
});
