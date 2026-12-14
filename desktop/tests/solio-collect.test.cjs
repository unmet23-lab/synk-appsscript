'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setImmediate: turn} = require('node:timers/promises');
const {createSolioCollect,SENT_FIELDS} = require('../src/solio-collect.cjs');
const {createFeatureStore} = require('../src/office-features.cjs');
const {emptyList,updateList} = require('../src/office-competitors-store.cjs');

const a = {synk_user_id:'test_member',sessionGeneration:1};
const key = {accountKey:a.synk_user_id};
const M = 60_000, H = 60*M, D = 24*H, market = 'market-demand';
const quota = {weekly:{left:20},session:{left:20}};
const rival = (name,url='https://'+name+'.example.org/') => ({name,url});
const full = () => ({identity:{oneLiner:'소개',industry:'교육'},audience:{targetCustomers:'청년'},
  essence:{products:'책',differentiators:'내구성'},competitors:[rival('one')]});
const only = {identity:{oneLiner:'소개'}};

function setup(canon=only) {
  const w = {at:+new Date(2026,11,10,8),canon:structuredClone(canon),disk:null,calls:[],jobs:[],env:{},
    live:a,allowed:true,region:'KR',q:{claude:quota,codex:quota},rivals:emptyList(),countries:[],sources:[],
    market:() => ({ok:true}),about:{tools:'기존 도구'},reservations:[],writes:0};
  const store = {...createFeatureStore('/test'),
    readJson:async () => {
      if (w.disk === 'broken') throw Object.assign(new Error(),{code:'BROKEN'});
      return structuredClone(w.disk);
    },
    writeJson:async (dir,name,value,current) => {
      assert.equal(current(),true);
      assert.ok(dir.endsWith(require('node:path').join('Office',a.synk_user_id,'features','collect','solio')));
      assert.equal(name,'list.json');
      w.disk = structuredClone(value);
      w.writes++;
    }};
  const tasks = {
    featureRows:async () => ({ok:true,tasks:structuredClone(w.jobs)}),
    cancelQueued:async (_a,id) => {
      const row = w.jobs.find(r => r.id === id);
      w.race?.(row);
      if (row.status !== 'queued') return {ok:true,cancelled:false};
      row.status = 'interrupted';
      return {ok:true,cancelled:true};
    },
    action:async (_a,id,action) => {
      assert.equal(action,'cancel');
      w.jobs.find(r => r.id === id).status = 'interrupted';
      return {ok:true};
    }};
  const features = {store,authorized:async () => w.allowed,isCurrent:account => w.live === account,
    snapshot:async () => ({ok:true,list:{sources:w.sources,rivals:structuredClone(w.rivals.rivals)},countries:w.countries}),
    collectAct:async (_a,{feature,action,args},job) => {
      w.calls.push({feature,action,args,job});
      if (action === 'run') return w.market();
      return store.line(a.synk_user_id,async () => {
        if (action === 'set-countries') w.countries = args.countries;
        else if (action === 'preset-apply') w.sources.push(args.packId);
        else if (action === 'about-save') Object.assign(w.about,args);
        else if (action === 'read' || action === 'scan') {
          w.reservations.push(structuredClone(w.disk.engines[feature]));
          if (w.reject) return {ok:false,code:w.reject};
          w.jobs.push({id:job.taskId,departmentId:'solio',feature,trigger:'collect',status:'queued',updatedAt:w.at});
        } else {
          // 엔진은 비밀로 보이는 주소와 틀린 값을 던져서 거절한다(updateList). 수집기가 받아들인 주소를 엔진이 거절하는 길도 흉내 낸다
          if (action === 'page-add' && w.refuse?.includes(args.url)) throw Object.assign(new Error('VALUE'),{code:'VALUE'});
          updateList(w.rivals,action,args,w.at);
        }
        return {ok:true};
      });
    }};
  w.restart = () => {
    w.c?.close();
    w.c = createSolioCollect({features,tasks,userData:'/test',now:() => w.at,quota:p => w.q[p],
      env:w.env,localeCountry:() => w.region,readCanon:async () => w.canon});
  };
  w.restart();
  w.state = (f='oss') => w.disk.engines[f];
  w.view = async (f='oss') => (await w.c.snapshot(a)).engines.find(x => x.feature === f);
  w.act = (action,args=key) => w.c.act(a,action,args);
  w.tick = async (delta=0) => { w.at += delta; assert.deepEqual(await w.c.tick(a),{ok:true}); };
  w.begin = async () => { assert.deepEqual(await w.act('on'),{ok:true}); await w.tick(10*M); };
  w.end = async (status='completed',reason=null,extra={featureCounted:true}) => {
    Object.assign(w.jobs.at(-1),{status,reason,updatedAt:w.at,...extra});
    await w.tick();
  };
  return w;
}

test('처음과 손상된 장부는 꺼짐으로만 읽고, 승인한 목록과 지문이 모두 맞아야 한다', async () => {
  const w = setup();
  for (w.disk of [null,'broken',{v:1,on:true}]) {
    await w.tick();
    const s = await w.c.snapshot(a);
    assert.deepEqual(s.consent,{needed:true,fields:SENT_FIELDS});
    assert.ok(s.engines.every(e => e.reason === 'OFF'));
    assert.equal(w.writes,0);
  }
  assert.equal(w.calls.length,0);
  for (const action of ['on','off','country']) assert.equal((await w.act(action,{accountKey:'somebody_else'})).code,'AUTH_CHANGED');
  await w.act('on');
  assert.equal(w.disk.consent.at,w.at);
  w.disk.consent.fields.pop();
  await w.tick(10*M);
  assert.equal((await w.view()).reason,'CONSENT_CHANGED');
  assert.equal((await w.c.snapshot(a)).consent.needed,true);
  assert.equal(w.jobs.length,0);
  await w.act('on');
  w.disk.consent.hash = 'old';
  await w.act('nudge');
  assert.equal(w.jobs.length,0);
  w.allowed = false;
  assert.equal((await w.act('on')).code,'NOT_ALLOWED');
});

test('계정 줄은 store.line을 다시 잡지 않고 첫 준비를 한 번만 실행한다', {timeout:3000}, async () => {
  const w = setup(full());
  await Promise.all([w.act('on'),w.tick(),w.act('nudge')]);
  assert.deepEqual(w.sources,['gov_startup']);
  assert.deepEqual(w.countries,['KR']);
  assert.deepEqual(w.about,{work:'소개',make:'책',tools:'기존 도구'});
  assert.equal(w.rivals.rivals[0].name,'one');
  assert.equal((await w.view()).reason,'SETTLING');
  w.at += 10*M;
  await Promise.all([w.tick(),w.tick(),w.act('nudge')]);
  assert.equal(w.jobs.length,1);
  assert.equal(w.jobs[0].feature,'contests');
  assert.equal(w.calls.filter(x => x.action === 'run').length,1);
  await w.end();
  assert.equal(w.jobs[1].feature,'oss');
  assert.deepEqual(w.calls.find(x => x.feature === 'oss' && x.action === 'scan').args,{provider:'claude',confirm:true});
  await w.end();
  assert.equal(w.jobs[2].feature,'competitors');
  await w.end();
  await w.act('off');
  await w.act('on');
  for (const action of ['preset-apply','set-countries','about-save','page-add']) assert.equal(w.calls.filter(x => x.action === action).length,1);
});

test('나라 선택은 지역 자동 설정과 같은 목록으로 확인하고, 준비되지 않은 칸은 따로 보인다', async () => {
  const w = setup(full());
  w.region = 'ZZ';
  await w.begin();
  assert.equal((await w.view(market)).reason,'NO_COUNTRY');
  assert.equal((await w.act('country',{...key,code:'ZZ'})).code,'VALUE');
  await w.act('country',{...key,code:'MN'});
  await w.tick();
  assert.deepEqual(w.countries,['MN']);
  assert.equal(w.calls.filter(x => x.action === 'run').length,1);
  const b = setup(null);
  await b.begin();
  assert.ok((await b.c.snapshot(a)).engines.every(e => e.reason === 'NO_CANON'));
  b.canon = {};
  await b.tick();
  assert.deepEqual((await b.c.snapshot(a)).engines.map(e => e.reason),['NO_INDUSTRY','NO_INDUSTRY','NO_COMPETITOR_URL','NO_ABOUT']);
  b.canon.identity = {industry:'교육'};
  await b.tick();
  assert.equal((await b.view(market)).reason,'NO_TARGET');
  assert.equal(b.about.work,'교육');
});

test('경쟁사 주소를 겹치지 않게 다섯 곳만 맞추고 이름을 바꿔도 번호와 페이지를 지킨다', async () => {
  const w = setup({competitors:[rival('a'),rival('b'),rival('c')]});
  await w.act('on');
  const [old,b,c] = structuredClone(w.rivals.rivals);
  w.canon.competitors = [rival('변경',old.pages[0].url),rival('중복',old.pages[0].url+'#x'),rival('b','https://new.example.org'),
    rival('c'),rival('d'),rival('e'),rival('six')];
  await w.tick();
  const list = w.rivals.rivals;
  assert.equal(list.length,5);
  assert.deepEqual(list.find(x => x.id === old.id),{...old,name:'변경'});
  assert.deepEqual(list.find(x => x.id === c.id),c);
  assert.ok(!list.some(x => x.id === b.id || x.name === 'six'));
  assert.ok(w.calls.some(x => x.action === 'owner-remove' && x.args.owner === b.id));
  assert.ok(w.calls.some(x => x.action === 'owner-rename'));
  w.canon.competitors = [rival('bad','https://a.example.org/?token=private'),rival('wrong','wrong'),rival('c')];
  await w.tick();
  assert.deepEqual(w.rivals.rivals,[c]);
  assert.equal((await w.view('competitors')).note,'넣지 못한 곳 2곳');
  const n = w.calls.length;
  await w.tick();
  assert.equal(w.calls.length,n);
  assert.ok(!JSON.stringify(w.disk).includes('private'));
  // 비밀로 보이는 주소는 엔진에 넘기기 전에 거른다. 엔진이 막아 주더라도 이 단언이 수집기의 거름을 지킨다
  assert.ok(!JSON.stringify(w.calls).includes('private'));
  w.canon.competitors = [];
  await w.tick();
  assert.equal(w.rivals.rivals.length,0);
  assert.equal(w.rivals.weekly.on,false);
  assert.ok(!w.calls.some(x => ['plan-draft','plan-fill','schedule','weekly'].includes(x.action)));
});

test('번호와 지문을 먼저 저장하며 행이 없는 채 다시 켜면 시도를 세지 않는다', async () => {
  const w = setup();
  await w.begin();
  const e = w.reservations[0];
  assert.equal(e.taskId,w.jobs[0].id);
  assert.equal(e.startedAt,w.at);
  assert.equal(e.runFp,e.fp);
  w.jobs.length = 0;
  w.restart();
  await w.tick();
  assert.notEqual(w.jobs[0].id,e.taskId);
  assert.equal(w.state().tries,0);
  assert.deepEqual(w.state().slot,e.slot);
});

test('끄기로 대기 행만 거두고, 이미 시작된 행과 사이에 시작한 행은 꺼진 동안에도 센다', async () => {
  for (const phase of ['queued','running','race']) {
    const w = setup();
    await w.begin();
    if (phase === 'race') w.race = row => { row.status = 'running'; };
    else w.jobs[0].status = phase;
    await w.act('off');
    if (phase === 'queued') {
      assert.equal(w.state().taskId,null);
      assert.equal(w.state().tries,0);
    } else {
      assert.equal(w.state().taskId,w.jobs[0].id);
      await w.end('failed','PROVIDER');
      assert.equal(w.state().tries,1);
      assert.equal(w.state().code,'PROVIDER');
    }
    await w.tick(D);
    assert.equal(w.jobs.length,1);
    assert.equal((await w.view()).state,'off');
  }
});

for (const status of ['terminal','paused']) test('꺼져도 30분을 넘긴 '+status+' 행은 STUCK으로 거둔다',async () => {
  const w = setup();
  await w.begin();
  Object.assign(w.jobs[0],{status,updatedAt:w.at + M});
  await w.act('off');
  await w.tick(31*M);
  assert.equal(w.jobs[0].status,status);
  await w.tick(1);
  assert.equal(w.jobs[0].status,'interrupted');
  assert.equal(w.state().code,'STUCK');
  assert.equal(w.state().tries,1);
});

test('실패 몫의 시각과 멈춤은 재동의와 재시작에도 남고 다음 몫은 처음 시각에서 센다', async () => {
  const w = setup();
  await w.begin();
  const slot = w.state().slot;
  w.at += H;
  await w.end('failed','WRITE');
  await w.act('off');
  w.restart();
  w.disk.consent.hash = 'old';
  await w.act('on');
  await w.act('nudge');
  assert.deepEqual(w.state().slot,slot);
  assert.equal(w.state().tries,1);
  assert.equal(w.state().stopped,true);
  await w.tick(7*D-H-1);
  assert.equal(w.jobs.length,1);
  await w.tick(1);
  assert.equal(w.state().slot.at,slot.at+7*D);
  assert.equal(w.jobs.length,2);
});

test('세 번을 쓴 뒤 한 번 더 열고 거둬도 끄기, 재동의, 다음 날에 표가 돌아오지 않는다',async () => {
  for (const cancel of [false,true]) {
    const w = setup();
    await w.begin();
    for (let i=0;i<3;i++) {
      await w.end('failed','PROVIDER');
      await w.act('off');
      w.restart();
      await w.act('on');
      assert.equal(w.state().tries,i+1);
      await w.tick(H);
    }
    assert.equal(w.jobs.length,3);
    assert.equal(w.state().stopped,true);
    await w.act('nudge');
    assert.equal(w.state().stopped,true);
    assert.deepEqual(w.state().nudgedFor,w.state().slot);
    if (!cancel) await w.end('failed','PROVIDER');
    for (let i=0;i<3;i++) {
      await w.act('off');
      await w.act('on');
      await w.act('nudge');
      await w.tick(D);
    }
    assert.equal(w.jobs.length,4);
    assert.equal(w.state().tries,cancel?3:4);
    assert.deepEqual(w.state().nudgedFor,w.state().slot);
  }
});

for (const [code,state,reason,delay] of [
  ['BUSY','waiting','BUSY'],['LIMIT','waiting','LOW_QUOTA',H],['STORAGE_FULL','waiting','BUSY',H],
  ['NO_SOURCES','blocked','NOT_CONFIGURED'],['ABOUT_EMPTY','blocked','NO_ABOUT'],
  ['NO_PLAN','blocked','NO_CANON'],['COUNTRIES_REQUIRED','blocked','NO_COUNTRY'],
  ['NOTICE','off','CONSENT_CHANGED'],['NOT_ALLOWED'],['AUTH_CHANGED'],
  // 넣기 거절로 멈춘 몫은 시도가 없어 한 번 더를 약속하지 않고, 다음 몫이 오는 때를 보인 뒤 그때 다시 낸다
  ['VALUE','failed','VALUE',7*D],['ID_CONFLICT','failed','ID_CONFLICT',7*D],['OTHER','failed','OTHER',7*D]
]) test('넣기 거절 '+code+'는 시도를 쓰지 않는다',async () => {
  const w = setup();
  w.reject = code;
  await w.act('on');
  w.at += 10*M;
  const reply = await w.c.tick(a);
  const e = w.state();
  assert.equal(e.tries,0);
  assert.deepEqual([e.taskId,e.startedAt,e.runFp],[null,null,null]);
  if (state) {
    const v = await w.view();
    assert.deepEqual([v.state,v.reason,v.nextAt],[state,reason,delay?w.at+delay:null]);
  } else assert.deepEqual(reply,{ok:false,code});
  if (delay || state === 'failed') {
    await w.act('nudge');
    assert.equal(w.reservations.length,1);
  }
  if (delay || code === 'BUSY') {
    w.reject = null;
    await w.tick(delay || 1);
    assert.equal(w.jobs.length,1);
  }
});

for (const code of ['WRITE','STORAGE','STORAGE_FULL','BROKEN','FEATURE_EXTRA_USAGE','LOGIN','NO_CLI','LIMIT',
  'AUTH_CHANGED','PROVIDER','UNREAD','SOURCES_FAILED','CANCELLED','NO_ANSWER']) test('결과와 재시도 '+code, async () => {
  const w = setup();
  await w.begin();
  if (code === 'CANCELLED') await w.end('interrupted','RESTART');
  else if (code === 'UNREAD' || code === 'SOURCES_FAILED')
    await w.end('completed',null,{featureCounted:false,featureCode:code === 'UNREAD'?null:code});
  else await w.end('failed',code);
  const e = w.state();
  if (code === 'AUTH_CHANGED') { assert.equal(e.tries,0); return; }
  assert.equal(e.tries,1);
  assert.equal(e.code,code);
  const stop = ['WRITE','STORAGE','STORAGE_FULL','BROKEN','FEATURE_EXTRA_USAGE'].includes(code);
  const login = ['LOGIN','NO_CLI'].includes(code);
  assert.equal(e.stopped,stop);
  assert.equal(e.until,stop?null:w.at+(login?6:1)*H);
  assert.equal((await w.view()).state,'failed');
  await w.act('nudge');
  if (stop || login || code === 'LIMIT') assert.equal(w.jobs.length,1);
  else {
    assert.equal(w.jobs.length,2);
    assert.deepEqual(w.state().nudgedFor,e.slot);
    await w.end('failed','PROVIDER');
    await w.act('nudge');
    assert.equal(w.jobs.length,2);
  }
});

test('LIMIT은 구독이 풀리는 때까지, 로그인과 설치 실패도 세 번 뒤에는 다음 몫까지 기다린다',async () => {
  for (const code of ['LIMIT','LOGIN','NO_CLI']) {
    const w = setup();
    await w.begin();
    for (let i=0;i<3;i++) {
      if (code === 'LIMIT') w.q.claude = {session:{left:0,reset:w.at+2*H}};
      await w.end('failed',code);
      w.q.claude = quota;
      const delay = (code === 'LIMIT'?2:6)*H;
      if (i<2) assert.equal(w.state().until,w.at+delay);
      await w.tick(delay);
      await w.act('nudge');
    }
    assert.equal(w.state().tries,3);
    assert.equal(w.state().stopped,true);
    assert.equal(w.jobs.length,3);
  }
});

test('로그인 회복, 두 창 20% 경계, 모름, 프록시와 Claude 사유 우선',async () => {
  const w = setup();
  w.q = {claude:{reason:'LOGIN'},codex:{}};
  await w.begin();
  assert.equal((await w.view()).reason,'LOGIN');
  w.q.claude = {reason:'NO_CLI'};
  await w.tick();
  assert.equal((await w.view()).reason,'NO_CLI');
  w.q.claude = {weekly:{left:95}};
  await w.tick();
  assert.equal((await w.view()).reason,'UNKNOWN');
  for (const kind of ['weekly','session']) {
    w.q.claude = {...quota,[kind]:{left:19.99,reset:w.at+H}};
    await w.act('nudge');
    const v = await w.view();
    assert.deepEqual([v.reason,v.nextAt],['LOW_QUOTA',w.at+H]);
  }
  w.q.codex = quota;
  w.q.claude = quota;
  w.env.HTTPS_PROXY = 'http://proxy.example.org';
  await w.tick();
  assert.equal((await w.view()).reason,'PROXY');
  assert.equal(w.jobs.length,0);
  delete w.env.HTTPS_PROXY;
  w.q.claude = {reason:'LOGIN'};
  await w.tick();
  assert.equal(w.state().provider,'codex');
  assert.equal(w.calls.at(-1).args.provider,'codex');
  await w.end('failed','PROVIDER');
  w.q.claude = quota;
  await w.tick(H);
  assert.equal(w.state().provider,'claude');
  assert.equal((await w.c.snapshot(a)).provider.last,'claude');
});

test('다른 수집의 활성 행과 사람의 대기를 앞지르지 않는다',async () => {
  const w = setup();
  await w.act('on');
  w.at += 10*M;
  for (const status of ['queued','running','paused','terminal']) {
    w.jobs = [{trigger:'collect',feature:'contests',departmentId:'solio',status}];
    await w.tick();
    assert.equal((await w.view()).reason,'BUSY');
  }
  w.jobs = [{status:'queued'}];
  await w.tick();
  assert.equal(w.reservations.length,0);
  w.jobs = [];
  await w.tick();
  assert.equal(w.reservations.length,1);
});

test('시장 수요는 구독과 겹쳐 한 번만 돌고, 꺼져도 결과를 적으며 재시작 때 30분 뒤 실패한다',async () => {
  const w = setup(full());
  const response = Promise.withResolvers();
  w.market = () => response.promise;
  await w.begin();
  await w.tick();
  assert.equal(w.jobs.length,1);
  assert.equal((await w.view(market)).state,'running');
  assert.equal(w.calls.filter(x => x.action === 'run').length,1);
  await w.act('off');
  response.resolve({ok:true});
  await turn();
  assert.equal(w.state(market).doneAt,w.at);
  await w.act('on');
  w.market = () => new Promise(() => {});
  await w.tick(30*D);
  w.restart();
  await w.tick(30*M+1);
  assert.equal(w.state(market).code,'RESTART');
  assert.equal(w.state(market).until,w.at+H);
});

test('시장 수요의 늦은 답과 계정 전환 뒤의 저장은 다른 회원에게 넘어가지 않는다',async () => {
  const w = setup(full());
  const response = Promise.withResolvers();
  w.market = () => response.promise;
  await w.begin();
  const writes = w.writes;
  w.live = {synk_user_id:'other_member'};
  response.resolve({ok:true});
  await turn();
  assert.equal((await w.c.tick(a)).code,'AUTH_CHANGED');
  assert.equal(w.writes,writes);
});

test('정규화한 지문, 마지막 변경 뒤 10분, 성공한 지문으로 복귀, 같은 날 한 번',async () => {
  const w = setup();
  await w.act('on');
  const fp = w.state().fp;
  w.canon.identity.oneLiner = '  소개  ';
  w.canon.identity.brandName = '다른 칸';
  await w.tick(9*M);
  assert.equal(w.state().fp,fp);
  w.canon.identity.oneLiner = '새 소개';
  await w.tick();
  await w.tick(10*M-1);
  assert.equal(w.jobs.length,0);
  await w.tick(1);
  assert.equal(w.jobs.length,1);
  await w.end();
  w.canon.identity.oneLiner = '수정';
  await w.tick();
  await w.tick(10*M);
  await w.act('nudge');
  assert.equal(w.jobs.length,1);
  w.canon.identity.oneLiner = '새 소개';
  await w.tick(D);
  await w.tick(10*M);
  assert.equal(w.jobs.length,1);
  w.canon.identity.oneLiner = '다음 날';
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs.length,2);
});

test('공모전은 3일, 오픈소스와 경쟁사는 7일, 시장 수요는 30일을 성공한 때부터 센다',async () => {
  const w = setup(full());
  await w.begin();
  await turn();
  const start = w.at;
  w.at += H;
  for (let i=0;i<3;i++) await w.end();
  for (const [f,days] of [['contests',3],['competitors',7],['oss',7],[market,30]]) {
    const v = await w.view(f);
    assert.equal(v.state,'idle');
    assert.equal(v.nextAt,start + days*D + (f === market ? 0 : H));
  }
  await w.tick(3*D-1);
  await w.act('nudge');
  assert.equal(w.jobs.length,3);
  await w.tick(1);
  assert.equal(w.jobs[3].feature,'contests');
  await w.end();
  await w.tick(4*D);
  await w.end();
  assert.equal(w.jobs.at(-1).feature,'oss');
  await w.end();
  assert.equal(w.jobs.at(-1).feature,'competitors');
  assert.equal(w.rivals.weekly.on,false);
});

test('실제 정본, 기능 저장소와 업무 줄로 자동 준비, 삽입, 거두기와 재시작을 잇는다', {timeout:15000}, async t => {
  const fs = require('node:fs/promises'), path = require('node:path');
  const userData = await fs.mkdtemp(path.join(require('node:os').tmpdir(),'solio-collect-'));
  const C = require('../src/solio-design-common.cjs');
  const dir = C.memberRoot(path.join(userData,'SolioCanon'),C.memberSubjectHash(a.synk_user_id));
  const canon = require('../src/solio-canon.cjs').normalizeCanon(full());
  const file = path.join(userData,'Office',a.synk_user_id,'features','collect','solio','list.json');
  const state = async () => JSON.parse(await fs.readFile(file,'utf8'));
  let at = Date.now(), collect;
  const tasks = require('../src/office-tasks.cjs').createOfficeTasks({userData,current:()=>a,authorized:()=>true,
    context:async()=>({ok:true,cap:0,cwd:'',name:'솔리오'}),run:()=>assert.fail('대기 중인 업무'),now:()=>at});
  t.after(async () => {
    collect?.close();
    tasks.close();
    await tasks.snapshot(a);
    await fs.rm(userData,{recursive:true,force:true});
  });
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'canon.json'),JSON.stringify(canon));
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,'{broken');
  const features = require('../src/office-features.cjs').createOfficeFeatures({userData,tasks,now:()=>at,
    collectTick:account=>collect.tick(account)});
  const create = () => createSolioCollect({userData,features,tasks,now:()=>at,localeCountry:()=>'KR',
    quota:p=>p==='codex'?quota:{reason:'LOGIN'},env:{}});
  collect = create();
  assert.equal((await collect.snapshot(a)).on,false);
  assert.equal(await fs.readFile(file,'utf8'),'{broken');
  // 실제 오픈소스 엔진의 about-save는 보내지 않은 칸을 지킨다(수집기는 work와 make만 보낸다)
  assert.deepEqual(await features.collectAct(a,{feature:'oss',action:'about-save',args:{tools:'기존 도구'}}),{ok:true});
  assert.deepEqual(await collect.act(a,'on',key),{ok:true});
  assert.deepEqual((await state()).seeded,{contests:true,'market-demand':true});
  const snap = feature=>features.snapshot(a,{feature,departmentId:'solio'});
  assert.equal((await snap('competitors')).list.rivals[0].name,'one');
  assert.deepEqual([(await snap('oss')).list.about.work,(await snap('oss')).list.about.tools],['소개','기존 도구']);
  assert.ok((await snap('contests')).list.sources.length);
  assert.deepEqual((await snap(market)).countries,['KR']);
  at += 10*M;
  await features.tick(a);
  // 이 기능 틀에는 나라 통계 읽기(readCountry)가 없어 시장 수요는 준비 안 됨으로 막히고 실행(바깥 통계 호출)이 뜨지 않는다
  assert.deepEqual([(await state()).engines[market].code,(await state()).engines[market].taskId],['NOT_CONFIGURED',null]);
  const row = (await tasks.snapshot(a)).tasks[0];
  assert.deepEqual([row.id,row.provider,row.trigger,row.status],[(await state()).engines.contests.taskId,'codex','collect','queued']);
  await collect.act(a,'off',key);
  assert.equal((await tasks.snapshot(a)).tasks[0].status,'interrupted');
  const saved = (await state()).engines.contests;
  assert.equal(saved.tries,0);
  assert.equal(saved.taskId,null);
  collect.close();
  collect = create();
  await collect.act(a,'on',key);
  assert.deepEqual((await state()).engines.contests.slot,saved.slot);
});

test('어제 열린 몫의 표를 오늘 썼으면 같은 날 새 지문의 한 시간도 건너뛰지 않는다',async () => {
  const w = setup();
  await w.begin();
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  await w.tick(D);
  await w.act('nudge');
  await w.end('failed','PROVIDER');
  w.canon.identity.oneLiner = '다음 몫';
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs.length,5);
  await w.end('failed','PROVIDER');
  w.restart();
  await w.act('nudge');
  assert.equal(w.jobs.length,5);
  await w.tick(H);
  assert.equal(w.jobs.length,6);
});

test('엔진이 넣기를 거절한 경쟁사는 건너뛰고 넣지 못한 곳으로 센다', async () => {
  const w = setup({competitors:[rival('c'),rival('d')]});
  w.refuse = ['https://d.example.org/'];
  await w.act('on');
  assert.ok(w.calls.some(x => x.action === 'page-add' && x.args.url === 'https://d.example.org/'));
  assert.deepEqual(w.rivals.rivals.map(r => r.name),['c']);
  assert.equal((await w.view('competitors')).note,'넣지 못한 곳 1곳');
});

test('다른 세션이 쥐었던 수집 업무가 AUTH_CHANGED로 끊기면 시도로 세지 않고 다시 낸다', async () => {
  const w = setup();
  await w.begin();
  assert.equal(w.jobs.length,1);
  Object.assign(w.jobs[0],{status:'interrupted',reason:'AUTH_CHANGED',updatedAt:w.at});
  await w.tick();
  assert.equal(w.state().tries,0);
  assert.notEqual(w.state().code,'CANCELLED');
  await w.tick(M);
  assert.equal(w.jobs.length,2);
  assert.equal(w.jobs[1].status,'queued');
  // 같은 끊김이라도 까닭이 없으면(사람이나 업무 줄이 거둔 것) 실패 표대로 한 번 센다
  Object.assign(w.jobs[1],{status:'interrupted',reason:null,updatedAt:w.at});
  await w.tick();
  assert.equal(w.state().tries,1);
  assert.equal(w.state().code,'CANCELLED');
});

test('앞 시장 실행이 아직 돌면 엔진의 겹침 거절은 시도로 세지 않고, 앞 실행이 끝난 뒤 다시 낸다', async () => {
  const w = setup(full());
  const late = Promise.withResolvers();
  let busy = false;
  // 실제 시장 수요 엔진은 같은 자리에서 도는 실행이 있으면 BUSY로 거절한다(office-feature-market-demand-host.cjs의 run)
  w.market = () => {
    if (busy) return {ok:false,code:'BUSY'};
    busy = true;
    return late.promise.finally(() => { busy = false; });
  };
  await w.begin();
  await w.tick(30*M+1);
  assert.equal(w.state(market).code,'RESTART');
  const tries = w.state(market).tries;
  await w.tick(H);
  await turn();
  assert.equal(w.state(market).code,'BUSY');
  assert.equal(w.state(market).tries,tries);
  late.resolve({ok:true});
  await turn();
  await w.tick(M);
  await turn();
  assert.equal(w.state(market).doneAt,w.at);
  assert.equal(w.state(market).code,null);
});

test('시장이 30분 넘게 답하지 않으면 늦은 답이 재시도 결과를 덮지 않는다', async () => {
  const w = setup(full());
  const late = Promise.withResolvers();
  w.market = () => late.promise;
  await w.begin();
  await w.tick(30*M+1);
  assert.equal(w.state(market).code,'RESTART');
  w.market = () => ({ok:true});
  await w.tick(H);
  await turn();
  assert.equal(w.state(market).doneAt,w.at);
  late.resolve({ok:false,code:'BROKEN'});
  await turn();
  assert.equal(w.state(market).code,null);
});

test('거절된 추가 시도도 먼저 적은 표를 돌려주지 않는다',async () => {
  const w = setup();
  await w.begin();
  await w.end('failed','PROVIDER');
  w.reject = 'BUSY';
  await w.act('nudge');
  assert.equal(w.reservations.length,2);
  assert.deepEqual(w.reservations[1].nudgedFor,w.state().slot);
  assert.deepEqual(w.state().nudgedFor,w.state().slot);
  assert.equal(w.state().tries,1);
});

test('비밀 주소만 있는 동안은 막히고, 정본에 정상 주소를 넣으면 맞춤을 다시 한다',async()=>{
  const w = setup({competitors:[rival('a','https://a.example.org/?token=hidden')]});
  await w.begin();
  assert.equal((await w.view('competitors')).reason,'NO_COMPETITOR_URL');
  assert.equal(w.jobs.length,0);
  w.canon.competitors = [rival('a')];
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs[0].feature,'competitors');
  assert.equal(w.state('competitors').list.skipped,0);
});

test('열린 몫에서 실패한 뒤 정본을 고쳐도 다음 날을 기다리지 않고 그 몫에서 한 시간 뒤 다시 한다',async () => {
  const w = setup();
  await w.begin();
  await w.end('failed','PROVIDER');
  const slot = w.state().slot;
  assert.equal(w.state().tries,1);
  w.canon.identity.oneLiner = '고친 소개';
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs.length,1);
  await w.tick(50*M);
  assert.equal(w.jobs.length,2);
  assert.deepEqual(w.state().slot,slot);
  assert.equal(w.state().runFp,w.state().fp);
  await w.end();
  await w.tick(H);
  assert.equal(w.jobs.length,2,'고친 지문으로 이룬 뒤에는 같은 날 또 내지 않는다');
  assert.equal((await w.view()).state,'idle');
});

test('고친 지문으로 이룬 몫은 이룬 때부터 간격을 세고, 옛 지문으로 되돌려도 안정과 하루 한도를 지킨다',async () => {
  const w = setup();
  await w.begin();
  await w.end('failed','PROVIDER');
  const slot = w.state().slot;
  w.canon.identity.oneLiner = '고친 소개';
  await w.tick();
  await w.tick(H);
  assert.equal(w.jobs.length,2);
  await w.end();
  const doneAt = w.state().doneAt;
  assert.deepEqual(w.state().slot,slot);
  assert.notEqual(w.state().doneFp,slot.fp);
  const view = await w.view();
  assert.equal(view.state,'idle');
  assert.equal(view.nextAt,doneAt + 7*D,'이룬 몫의 다음 몫은 이룬 때부터 센다');
  w.canon.identity.oneLiner = '소개';
  await w.tick();
  assert.equal(w.state().fp,slot.fp);
  assert.equal(w.jobs.length,2,'몫의 옛 지문으로 되돌려도 바로 내지 않는다');
  assert.equal((await w.view()).reason,'SETTLING');
  await w.tick(10*M);
  await w.tick(H);
  assert.equal(w.jobs.length,2,'같은 날에는 지문으로 다시 돌지 않는다');
  await w.tick(D);
  assert.equal(w.jobs.length,3,'다음 날 되돌린 지문을 한 번 읽는다');
  assert.equal(w.state().slot.fp,slot.fp);
});

test('세 번을 채워 멈춘 몫은 정본을 고쳐도 그날 오늘 점검으로 한 번 더 하고, 다음 날 새 몫을 연다',async () => {
  const w = setup();
  w.at = +new Date(2026,11,10,8);
  await w.begin();
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  assert.equal(w.jobs.length,3);
  assert.equal(w.state().stopped,true);
  const slot = w.state().slot;
  w.canon.identity.oneLiner = '고친 소개';
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs.length,3,'저절로는 다시 하지 않는다');
  const view = await w.view();
  assert.equal(view.state,'failed');
  assert.equal(view.nextAt,null);
  await w.act('nudge');
  assert.equal(w.jobs.length,4,'화면이 약속한 한 번 더를 고친 정본으로 한다');
  assert.deepEqual(w.state().slot,slot);
  assert.deepEqual(w.state().nudgedFor,slot);
  assert.equal(w.state().runFp,w.state().fp);
  await w.end('failed','PROVIDER');
  await w.act('nudge');
  assert.equal(w.jobs.length,4,'몫마다 한 번뿐이다');
  await w.tick(D);
  assert.equal(w.jobs.length,5,'다음 날 고친 지문의 새 몫을 연다');
  assert.equal(w.state().slot.fp,w.state().fp);
  assert.equal(w.state().tries,0);
  await w.end();
  assert.equal((await w.view()).state,'idle');
});

// 설계 검토 r3: 판정과 화면은 같은 timing()과 canNudge()를 읽고, 이룬 지문으로 되돌린 지문 몫은 할 일이 없다
test('이룬 지문으로 되돌린 지문 몫은 할 일이 없어 저절로도 오늘 점검으로도 다시 하지 않고, 간격이 차면 새 몫을 연다',async () => {
  const w = setup();
  await w.begin();
  await w.end();
  const {doneAt,doneFp} = w.state();
  await w.tick(D);
  w.canon.identity.oneLiner = '고친 소개';
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs.length,2,'다음 날 고친 정본으로 지문 몫을 연다');
  await w.end('failed','PROVIDER');
  w.canon.identity.oneLiner = '소개';
  await w.tick();
  assert.equal(w.state().fp,doneFp);
  const view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['idle',doneAt + 7*D],'되돌리면 이룬 몫의 간격까지 쉰다');
  await w.tick(H);
  await w.act('nudge');
  await w.tick(H);
  assert.equal(w.jobs.length,2,'이룬 것과 같은 입력은 간격 안에 다시 모으지 않는다');
  await w.tick(doneAt + 7*D - w.at);
  assert.equal(w.jobs.length,3,'간격이 차면 새 몫을 연다');
  assert.equal(w.state().tries,0);
});

test('세 번 멈춘 지문 몫을 이룬 지문으로 되돌리면 그날도 다음 날도 쉬고 한 번 더를 약속하지 않는다',async () => {
  const w = setup();
  await w.begin();
  await w.end();
  const {doneAt} = w.state();
  await w.tick(D);
  w.canon.identity.oneLiner = '고친 소개';
  await w.tick();
  await w.tick(10*M);
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  assert.equal(w.jobs.length,4);
  assert.equal(w.state().stopped,true);
  let view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['failed',null],'고친 지문의 몫은 오늘 점검의 한 번 더를 받는다');
  w.canon.identity.oneLiner = '소개';
  view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['idle',doneAt + 7*D],'판정 전에도 되돌린 정본으로 읽어 쉰다');
  await w.tick();
  await w.act('nudge');
  assert.equal(w.jobs.length,4,'되돌린 날 한 번 더도 넣지 않는다');
  await w.tick(D);
  view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['idle',doneAt + 7*D],'다음 날에도 실패와 한 번 더를 보이지 않는다');
  await w.act('nudge');
  assert.equal(w.jobs.length,4);
});

test('한 번 더를 쓰고 또 실패하면 화면은 더 약속하지 않고 다음 몫의 때를 보이며 그때 실제로 다시 한다',async () => {
  const w = setup();
  await w.begin();
  const slot = w.state().slot;
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  let view = await w.view();
  assert.deepEqual([view.state,view.reason,view.nextAt],['failed','PROVIDER',null],'세 번 멈추면 한 번 더를 약속한다');
  await w.act('nudge');
  assert.equal(w.jobs.length,4);
  await w.end('failed','PROVIDER');
  view = await w.view();
  assert.deepEqual([view.state,view.reason,view.nextAt],['failed','PROVIDER',slot.at + 7*D],'표를 쓴 뒤에는 다음 몫의 때를 보인다');
  await w.act('nudge');
  await w.tick(slot.at + 7*D - 1 - w.at);
  assert.equal(w.jobs.length,4);
  await w.tick(1);
  assert.equal(w.jobs.length,5,'보인 때에 다시 한다');
});

test('로그인, 설치, 사용량 한도로 세 번 멈추면 한 번 더를 약속하지 않고 다음 몫의 때를 보인다',async () => {
  for (const code of ['LOGIN','NO_CLI','LIMIT']) {
    const w = setup();
    await w.begin();
    const slot = w.state().slot;
    for (let i=0;i<3;i++) {
      if (code === 'LIMIT') w.q.claude = {session:{left:0,reset:w.at+2*H}};
      await w.end('failed',code);
      w.q.claude = quota;
      await w.tick((code === 'LIMIT'?2:6)*H);
    }
    assert.equal(w.state().stopped,true,code);
    const view = await w.view();
    assert.deepEqual([view.state,view.reason,view.nextAt],['failed',code,slot.at + 7*D],code);
    await w.act('nudge');
    assert.equal(w.jobs.length,3,code);
  }
});

test('어제 몫의 표를 오늘 쓰고 같은 날 새 지문 몫이 세 번 멈추면 그날은 약속하지 않고 다음 날 한 번 더를 받는다',async () => {
  const w = setup();
  await w.begin();
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  await w.tick(D);
  await w.act('nudge');
  assert.equal(w.jobs.length,4,'어제 몫의 표를 오늘 쓴다');
  await w.end('failed','PROVIDER');
  w.canon.identity.oneLiner = '다음 소개';
  await w.tick();
  await w.tick(10*M);
  assert.equal(w.jobs.length,5,'멈춘 몫을 연 다음 날이라 고친 지문의 새 몫을 연다');
  const slot = w.state().slot;
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  assert.equal(w.jobs.length,7);
  let view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['failed',slot.at + 7*D],'표를 쓴 날 연 몫은 그날 한 번 더를 약속하지 않는다');
  await w.act('nudge');
  assert.equal(w.jobs.length,7);
  await w.tick(D);
  view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['failed',null],'다음 날에는 한 번 더를 약속한다');
  await w.act('nudge');
  assert.equal(w.jobs.length,8,'약속한 한 번 더를 실제로 넣는다');
});

test('오늘 이룬 몫 뒤에 정본을 고치면 안정 동안에도 화면은 실제로 여는 다음 날을 보인다(GPT 화면 검수 GC2)',async () => {
  const w = setup();
  await w.begin();
  await w.end();
  const doneAt = w.state().doneAt, midnight = new Date(doneAt).setHours(24,0,0,0);
  w.canon.identity.oneLiner = '고친 소개';
  let view = await w.view();
  assert.deepEqual([view.state,view.reason,view.nextAt],['waiting','SETTLING',midnight],'안정이 끝나도 그날은 열지 않으니 다음 날을 보인다');
  await w.tick(10*M);
  await w.tick(H);
  assert.equal(w.jobs.length,1,'같은 날에는 고친 정본으로 다시 돌지 않는다');
  view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['idle',midnight]);
});

test('멈춘 뒤 정본을 고치면 다음 판정을 기다리지 않고 화면이 10분 안정을 먼저 보이고, 안정 뒤에 한 번 더를 약속한다',async () => {
  const w = setup();
  await w.begin();
  for (let i=0;i<3;i++) {
    await w.end('failed','PROVIDER');
    await w.tick(H);
  }
  w.canon.identity.oneLiner = '고친 소개';
  let view = await w.view();
  assert.deepEqual([view.state,view.reason,view.nextAt],['waiting','SETTLING',w.at + 10*M],'판정 전에도 고친 정본으로 읽는다');
  await w.tick(4*M);
  view = await w.view();
  assert.deepEqual([view.state,view.reason,view.nextAt],['waiting','SETTLING',w.state().fpAt + 10*M]);
  await w.act('nudge');
  assert.equal(w.jobs.length,3,'안정 동안에는 한 번 더도 기다린다');
  await w.tick(10*M);
  view = await w.view();
  assert.deepEqual([view.state,view.nextAt],['failed',null],'안정이 지나면 그날의 한 번 더를 약속한다');
  await w.act('nudge');
  assert.equal(w.jobs.length,4);
  assert.equal(w.state().runFp,w.state().fp);
});

test('시장 수요가 도는 사이 다시 로그인하면 옛 로그인이 적지 못한 결과를 같은 회원의 다음 판정이 적는다',async () => {
  for (const [answer,tries,runs] of [[{ok:true},1,1],[{ok:false,code:'AUTH_CHANGED'},0,2]]) {
    const w = setup(full());
    const response = Promise.withResolvers();
    w.market = () => response.promise;
    await w.begin();
    const id = w.state(market).taskId;
    assert.ok(id);
    const again = {synk_user_id:a.synk_user_id,sessionGeneration:2};
    w.live = again;
    response.resolve(answer);
    await turn();
    await turn();
    assert.equal(w.state(market).taskId,id,'옛 로그인의 줄은 적지 못한다');
    w.market = () => ({ok:true});
    assert.deepEqual(await w.c.tick(again),{ok:true});
    await turn();
    assert.equal(w.calls.filter(x => x.action === 'run').length,runs);
    if (runs === 1) {
      assert.equal(w.state(market).taskId,null);
      assert.equal(w.state(market).tries,tries);
      assert.ok(w.state(market).doneAt !== null);
    } else assert.equal(w.state(market).tries,tries + 1,'로그아웃으로 끊긴 실행은 세지 않고 다시 낸 실행만 센다');
  }
});

test('끝난 수집 업무는 다음 판정을 기다리지 않고 화면 읽기에서 바로 거둔다',async () => {
  const w = setup();
  await w.begin();
  assert.equal((await w.view()).state,'queued');
  Object.assign(w.jobs[0],{status:'completed',featureCounted:true,updatedAt:w.at});
  const v = await w.view();
  assert.deepEqual([v.state,v.lastDoneAt],['idle',w.at]);
  assert.equal(w.state().taskId,null);
  assert.equal(w.jobs.length,1,'화면 읽기는 새 업무를 내지 않는다');
  w.c.close();
  w.restart();
  w.disk.on = false;
  w.disk.engines.oss.taskId = 'kept';
  assert.equal((await w.view()).state,'off');
  assert.equal(w.state().taskId,'kept','꺼진 동안의 화면 읽기는 업무를 거두지 않는다');
});

test('실패한 뒤 정본의 필요한 칸을 비우면 앞선 실패 대신 비운 칸을 알린다',async () => {
  const w = setup();
  await w.begin();
  await w.end('failed','PROVIDER');
  assert.equal((await w.view()).state,'failed');
  w.canon.identity.oneLiner = '';
  let v = await w.view();
  assert.deepEqual([v.state,v.reason],['blocked','NO_ABOUT']);
  await w.tick(H);
  assert.equal(w.jobs.length,1);
  w.canon.identity.oneLiner = '소개';
  v = await w.view();
  assert.deepEqual([v.state,v.reason],['failed','PROVIDER']);
});

test('두 창이 모두 낮으면 둘 다 다시 차는 늦은 때를 보이고, 남은 양을 모르는 창의 시각은 쓰지 않는다',async () => {
  for (const [weekly,expect] of [[{left:10,reset:5*D},5*D],[{left:null,reset:30*M},H]]) {
    const w = setup();
    const t0 = w.at;
    w.q = {claude:{weekly:{...weekly,reset:t0+weekly.reset},session:{left:5,reset:t0+H}},codex:{reason:'LOGIN'}};
    await w.begin();
    const v = await w.view();
    assert.deepEqual([v.reason,v.nextAt],['LOW_QUOTA',t0+expect]);
  }
});

test('시장 수요가 실패를 답하면 시도로 세어 한 시간 뒤 다시 하고, 막힘 답은 세지 않고 막힘으로 둔다',async () => {
  const w = setup(full());
  w.market = () => ({ok:false,code:'COLLECT'});
  await w.begin();
  await turn();
  assert.deepEqual([w.state(market).tries,w.state(market).code,w.state(market).until],[1,'COLLECT',w.at+H]);
  assert.equal((await w.view(market)).state,'failed');
  for (let i=0;i<2;i++) { await w.tick(H); await turn(); }
  assert.equal(w.calls.filter(x => x.action === 'run').length,3);
  assert.equal(w.state(market).stopped,true);
  await w.tick(H);
  assert.equal(w.calls.filter(x => x.action === 'run').length,3,'세 번 뒤에는 멈춘다');
  const v = setup(full());
  v.market = () => ({ok:false,code:'COUNTRIES_REQUIRED'});
  await v.begin();
  await turn();
  assert.deepEqual([v.state(market).tries,v.state(market).code],[0,'NO_COUNTRY']);
  assert.deepEqual([(await v.view(market)).state,(await v.view(market)).reason],['blocked','NO_COUNTRY']);
});

test('nudge는 계정 열쇠 없이도 받고, 다른 열쇠는 거절하며, 켜기와 끄기는 열쇠가 있어야 한다',async () => {
  const w = setup();
  await w.begin();
  await w.end('failed','PROVIDER');
  for (let i=0;i<2;i++) { await w.tick(H); await w.end('failed','PROVIDER'); }
  assert.equal(w.state().stopped,true);
  assert.equal((await w.c.act(a,'nudge',{accountKey:'somebody_else'})).code,'AUTH_CHANGED');
  assert.equal(w.jobs.length,3);
  for (const action of ['on','off']) assert.equal((await w.c.act(a,action)).code,'AUTH_CHANGED');
  await w.tick(D);
  assert.deepEqual(await w.c.act(a,'nudge'),{ok:true});
  assert.equal(w.jobs.length,4,'열쇠 없는 nudge도 한 번 더 낸다');
});

test('이미 넣은 꾸러미가 비면 또 넣지 않고 다음 엔진에 차례를 준다',async()=>{
  const w = setup(full());
  await w.act('on');
  w.sources = [];
  w.reject = 'NO_SOURCES';
  await w.tick(10*M);
  w.reject = null;
  await w.tick(2*M);
  assert.equal(w.calls.filter(x => x.action === 'preset-apply').length,1);
  assert.equal((await w.view('contests')).state,'blocked');
  assert.equal(w.jobs.at(-1).feature,'oss');
});
