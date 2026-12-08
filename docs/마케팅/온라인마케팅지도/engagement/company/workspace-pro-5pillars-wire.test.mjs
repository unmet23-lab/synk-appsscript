// 교차 검수 ws-5pillars-server-wire-20261208 회귀(GPT P1 GA1 · GA2 · GA3).
// GA1: 결재판 수집 자료 결정은 expectedDecidedAt(null)으로 낙관적 동시성 검사를 받는다(다른 탭이 먼저 고른 판단을 덮지 않는다).
// GA2: 상위 25% 후속 후보 캐시는 성과 학습이 읽는 모든 저장소 세대 + SQLite data_version으로 무효화된다(채널 보관 즉시 탈락).
// GA3: 공동 템플릿에서 삭제한 디자인 참고 줄은 결재판 목록과 total에서 빠진다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Store} from './store.mjs';
import {createCollectedService,COLLECTED_KINDS} from './collected.mjs';
import {createHitFollowupService,HIT_FOLLOWUP_KIND} from './hit-followup.mjs';

const NOW=Date.parse('2026-12-08T03:00:00.000Z');
const DAY=86400000;

function isolatedServerEnv(source){
  const env={};
  for(const [name,value] of Object.entries(source))if(!/^SYNK_COMPANY_|^MESSENGER_DATA_DIR$/i.test(name))env[name]=value;
  return env;
}
async function runServerScript(run){
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  return promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],
    {encoding:'utf8',timeout:110000,maxBuffer:4*1024*1024,env:isolatedServerEnv(process.env)});
}
function storeFixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-5pillars-wire-')),store=new Store(directory);
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {directory,store};
}

// ── GA1 서비스 단위: expectedDecidedAt 검사 ──

test('GA1 서비스: expectedDecidedAt은 null(판단 전) · 같은 시각일 때만 통과하고, 어긋나면 409로 아무것도 바꾸지 않으며, 잘못된 값은 400, 미전달은 예전처럼 덮는다',t=>{
  const {store}=storeFixture(t);
  let now=NOW;
  const clock=()=>new Date(now).toISOString();
  const collected=createCollectedService({store,clock,sessionAlive:()=>true});
  const admin=store.createUser({email:'wire-admin@example.test',name:'Admin',role:'admin'});
  const ctx=session=>({session,expiresAt:new Date(now+7*DAY).toISOString()});
  const row=id=>({id,title:id,url:`https://github.com/synthetic/${id}`,source:'GitHub 인기',collectedAt:'2026-12-02',firstSeenAt:'2026-11-26',facts:[{label:'라이선스',value:'MIT'}],
    readme:{quote:'npm i x',url:`https://github.com/synthetic/${id}#readme`,matched:true},take:{where:'검수 도구',how:'작게 시험',gain:'',cost:'반나절',risk:''},reviewers:['카본'],localPath:''});
  collected.snapshot(admin,'opensource',{version:1,generatedAt:clock(),rows:[row('alpha'),row('beta')]},ctx('pc-tool'));
  const tab=ctx('browser');
  const decisionOf=id=>collected.view(admin,'opensource',tab).rows.find(r=>r.id===id).decision;
  const ledger=()=>JSON.stringify(store.all(COLLECTED_KINDS.decision));

  // 다른 탭이 먼저 사유를 붙여 「안 씀」
  now+=1000;
  collected.decide(admin,'opensource',{id:'alpha',status:'안 씀',note:'라이선스가 맞지 않음',expectedDecidedAt:null},tab);
  const first=decisionOf('alpha');
  assert.deepEqual([first.status,first.note],['안 씀','라이선스가 맞지 않음']);
  // 오래된 결재판 payload(expectedDecidedAt:null)로 「써 볼 것」 → 409, 원장은 그대로
  const before=ledger();
  now+=1000;
  assert.throws(()=>collected.decide(admin,'opensource',{id:'alpha',status:'써 볼 것',expectedDecidedAt:null},tab),{status:409,code:'SYNK_COLLECTED_DECISION_CHANGED',message:'다른 화면에서 판단이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.'});
  assert.equal(ledger(),before,'409는 판단 · 메모를 건드리지 않는다');
  // 어긋난 시각도 409(지우기 포함)
  assert.throws(()=>collected.decide(admin,'opensource',{id:'alpha',status:'써 볼 것',expectedDecidedAt:new Date(Date.parse(first.decidedAt)-1).toISOString()},tab),{status:409,code:'SYNK_COLLECTED_DECISION_CHANGED'});
  assert.throws(()=>collected.decide(admin,'opensource',{id:'alpha',status:'',expectedDecidedAt:null},tab),{status:409,code:'SYNK_COLLECTED_DECISION_CHANGED'});
  // 판단이 없는 줄에 시각을 보내면 409
  assert.throws(()=>collected.decide(admin,'opensource',{id:'beta',status:'보류',expectedDecidedAt:first.decidedAt},tab),{status:409,code:'SYNK_COLLECTED_DECISION_CHANGED'});
  assert.equal(ledger(),before);
  // 같은 시각(밀리초를 생략한 같은 때 포함)이면 바뀐다
  assert.match(first.decidedAt,/\.000Z$/);
  const sameSecond=first.decidedAt.replace('.000Z','Z');
  collected.decide(admin,'opensource',{id:'alpha',status:'써 볼 것',note:'다시 보니 쓸 만함',expectedDecidedAt:sameSecond},tab);
  assert.deepEqual([decisionOf('alpha').status,decisionOf('alpha').note],['써 볼 것','다시 보니 쓸 만함']);
  // 잘못된 꼴은 400
  for(const bad of [123,true,{},[],'','2026-12-08','not-a-time','2026-02-30T00:00:00.000Z','2026-12-08T03:00:00+09:00'])
    assert.throws(()=>collected.decide(admin,'opensource',{id:'alpha',status:'보류',expectedDecidedAt:bad},tab),{status:400,code:'SYNK_COLLECTED_INVALID'},JSON.stringify(bad));
  // 미전달(예전 클라이언트)은 그대로 덮어쓴다
  now+=1000;
  collected.decide(admin,'opensource',{id:'alpha',status:'보류'},tab);
  assert.equal(decisionOf('alpha').status,'보류');
  // 판단 전 줄에 null은 통과
  collected.decide(admin,'opensource',{id:'beta',status:'안 씀',expectedDecidedAt:null},tab);
  assert.equal(decisionOf('beta').status,'안 씀');
});

// ── GA2 서비스 단위: 캐시 열쇠 ──

test('GA2 서비스: 후보 캐시는 채널 · 게시 준비 · 제작 · 팀 · 사용자 · 성과 기록 변경과 다른 프로세스의 DB 쓰기에 바로 풀리고, 후속 제안 문서 쓰기에는 유지된다',t=>{
  const {directory,store}=storeFixture(t);
  const card={entryId:'entry-1',title:'터진 릴스',channelName:'SYNK 랩',platform:'instagram',url:'https://www.instagram.com/reel/Hit1/',
    format:{id:'reels-3cut',label:'3컷 전후 비교'},status:'ready',observedAt:new Date(NOW-2*DAY).toISOString(),dueAt:new Date(NOW-2*DAY).toISOString(),
    facts:[{id:'views',label:'조회수',value:1200,unit:'count',comparison:{status:'ready',median:400,deltaPercent:200,sampleCount:4,standing:{label:'top25',sampleCount:4}}}],
    experiments:[{id:'repeat-format',title:'같은 형식으로 세 편 더',change:'형식과 길이, 도입은 그대로',measure:'72시간 숫자를 같은 방식으로 남겨요'}]};
  const learning={calls:0,cards:[card],workspace(){this.calls++;return {cards:this.cards};}};
  const hits=createHitFollowupService({store,publicationLearning:learning,clock:()=>NOW});
  const admin=store.createUser({email:'wire-hit@example.test',name:'Admin',role:'admin'});
  hits.candidates(admin);
  const calls=learning.calls;
  hits.candidates(admin);
  assert.equal(learning.calls,calls,'바뀐 것이 없으면 캐시를 쓴다');
  store.put(HIT_FOLLOWUP_KIND,'hit:unrelated',{id:'hit:unrelated',entryId:'x',status:'done'});
  hits.candidates(admin);
  assert.equal(learning.calls,calls,'후속 제안 자체 쓰기는 캐시를 풀지 않는다');
  let expected=calls;
  for(const kind of ['channels','studioPublicationPackages','studioProductions','teams','users','postPerformanceEntries']){
    store.put(kind,'wire-'+kind,{id:'wire-'+kind,active:true});
    hits.candidates(admin);
    assert.equal(learning.calls,++expected,`${kind} 변경은 캐시를 푼다`);
  }
  // 다른 프로세스(다른 연결)가 같은 DB에 쓰면 data_version이 바뀌어 캐시가 풀린다
  const other=new DatabaseSync(join(directory,'company.sqlite'));
  try{other.exec('PRAGMA busy_timeout=5000');other.prepare('INSERT INTO documents(kind,id,body) VALUES (?,?,?)').run('wireExternal','x','{}');}
  finally{other.close();}
  hits.candidates(admin);
  assert.equal(learning.calls,++expected,'외부 DB 커밋은 캐시를 푼다');
  hits.candidates(admin);
  assert.equal(learning.calls,expected,'그 뒤에는 다시 캐시를 쓴다');
  // store.db가 없는 모의 저장소에서도 안전하다
  const mock={all:()=>[],get:()=>null,put(){},transaction:fn=>fn(),generation:()=>0};
  const bare=createHitFollowupService({store:mock,publicationLearning:learning,clock:()=>NOW});
  assert.equal(bare.candidates(admin).length,1);
});

// ── GA1 · GA3 실제 회사 서버 HTTP ──

test('GA1 · GA3 실제 회사 서버 HTTP: 결재판 수집 자료 카드는 expectedDecidedAt:null을 싣고 두 탭 엇갈림을 409로 막으며, 삭제한 디자인 참고 줄은 목록과 total에서 바로 빠진다',{timeout:120000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-5pillars-wire-http-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const password='synthetic-5pillars-wire-password';
    let app;
    try{
      app=createCompanyApp({dataDir:directory,messengerDataDir:join(directory,'messenger'),port:0,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
      const users={robot:app.store.createUser({name:'Synthetic automation',email:'wire-robot@example.test',role:'admin',password}),
        boss:app.store.createUser({name:'Synthetic boss',email:'wire-boss@example.test',role:'admin',password})};
      const address=await app.start(),base='http://127.0.0.1:'+address.port,origin=app.origin;
      const login=async user=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:origin,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
        assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
      const call=async(who,path,method='GET',body)=>{
        const r=await fetch(base+path,{method,headers:{Origin:origin,Cookie:who.cookie,'content-type':'application/json','sec-fetch-site':'same-origin','x-csrf-token':who.details.csrfToken},...(body!==undefined?{body:JSON.stringify(body)}:{})});
        return {status:r.status,body:await r.json().catch(()=>null)};
      };
      const robot=await login(users.robot),boss=await login(users.boss);
      const collectedRow=(id,title,over={})=>({id,title,url:`https://github.com/synthetic/${title}`,source:'GitHub 인기',collectedAt:'2026-12-02',firstSeenAt:'2026-11-26',facts:[{label:'라이선스',value:'MIT'}],
        readme:{quote:'npm i x',url:`https://github.com/synthetic/${title}#readme`,matched:true},take:{where:'검수 도구',how:'작게 시험',gain:'',cost:'반나절',risk:''},reviewers:['카본'],localPath:'',...over});
      assert.equal((await call(robot,'/api/collected/opensource/snapshot','POST',{version:1,generatedAt:new Date().toISOString(),rows:[collectedRow('github:synthetic/alpha','alpha'),collectedRow('github:synthetic/beta','beta')]})).status,200);

      // ── GA1: 두 관리자 탭 ──
      const deck=await call(boss,'/api/ops-quick-decisions?source=collected');
      assert.equal(deck.status,200,JSON.stringify(deck.body));
      const alpha=deck.body.items.find(card=>card.id==='github:synthetic/alpha');
      assert.ok(alpha,JSON.stringify(deck.body.items.map(card=>card.id)));
      assert.deepEqual(alpha.decide.ok,{id:'github:synthetic/alpha',status:'써 볼 것',expectedDecidedAt:null});
      assert.deepEqual(alpha.decide.no,{id:'github:synthetic/alpha',status:'안 씀',expectedDecidedAt:null});
      // 다른 탭(수집 자료 화면)이 먼저 사유를 붙여 「안 씀」
      const other=await call(boss,'/api/collected/opensource/decision','POST',{id:'github:synthetic/alpha',status:'안 씀',note:'라이선스가 맞지 않음'});
      assert.equal(other.status,200,JSON.stringify(other.body));
      // 결재판 탭은 오래된 payload로 「써 볼 것」 → 409
      const stale=await call(boss,alpha.decide.url,alpha.decide.method,alpha.decide.ok);
      assert.equal(stale.status,409,JSON.stringify(stale.body));assert.equal(stale.body.code,'SYNK_COLLECTED_DECISION_CHANGED');
      const view=async()=>(await call(boss,'/api/collected/opensource')).body.rows.find(row=>row.id==='github:synthetic/alpha').decision;
      const kept=await view();
      assert.deepEqual([kept.status,kept.note],['안 씀','라이선스가 맞지 않음'],'기존 판단과 메모가 남는다');
      // 판단한 줄은 결재판에서 빠진다
      const after=await call(boss,'/api/ops-quick-decisions?source=collected');
      assert.deepEqual(after.body.items.map(card=>card.id),['github:synthetic/beta']);
      // 본 시각과 같으면 수정 성공
      const fixed=await call(boss,'/api/collected/opensource/decision','POST',{id:'github:synthetic/alpha',status:'써 볼 것',note:'다시 보니 쓸 만함',expectedDecidedAt:kept.decidedAt});
      assert.equal(fixed.status,200,JSON.stringify(fixed.body));
      const changed=await view();
      assert.deepEqual([changed.status,changed.note],['써 볼 것','다시 보니 쓸 만함']);
      // 지난 시각은 409
      assert.equal((await call(boss,'/api/collected/opensource/decision','POST',{id:'github:synthetic/alpha',status:'보류',expectedDecidedAt:new Date(Date.parse(changed.decidedAt)-1000).toISOString()})).body.code,'SYNK_COLLECTED_DECISION_CHANGED');
      // 잘못된 타입 · 형식은 400
      for(const bad of [123,false,{},'yesterday','2026-12-08']){
        const r=await call(boss,'/api/collected/opensource/decision','POST',{id:'github:synthetic/alpha',status:'보류',expectedDecidedAt:bad});
        assert.equal(r.status,400,JSON.stringify(bad));assert.equal(r.body.code,'SYNK_COLLECTED_INVALID');
      }
      assert.equal((await view()).status,'써 볼 것');
      // 미전달(기존 클라이언트)은 예전처럼 덮어쓴다
      assert.equal((await call(boss,'/api/collected/opensource/decision','POST',{id:'github:synthetic/alpha',status:'보류',note:'기존 화면'})).status,200);
      assert.deepEqual([(await view()).status,(await view()).note],['보류','기존 화면']);
      // 결재판 payload 그대로(판단 전 줄 beta)는 성공
      const beta=after.body.items[0];
      assert.equal((await call(boss,beta.decide.url,beta.decide.method,beta.decide.no)).status,200);

      // ── GA3: 삭제한 디자인 참고 줄 ──
      const designRow=id=>({id,title:'Garcy Studio',url:`https://www.awwwards.com/sites/${id.split(':')[1]}`,source:'Awwwards 오늘의 사이트',collectedAt:'2026-12-05',firstSeenAt:'2026-12-05',
        facts:[{label:'제목 글꼴',value:'Inter 72px'}],readme:null,take:{where:'랜딩 첫 화면',how:'큰 제목',gain:'',cost:'',risk:''},reviewers:['SOL'],localPath:''});
      const pushed=await call(robot,'/api/collected/design/snapshot','POST',{version:1,generatedAt:new Date().toISOString(),rows:[designRow('awwwards:keep'),designRow('awwwards:gone')],expectedExclusionsSeq:0});
      assert.equal(pushed.status,200,JSON.stringify(pushed.body));
      const designDeck=async()=>(await call(boss,'/api/ops-quick-decisions?source=collected')).body;
      const beforeDelete=await designDeck();
      assert.deepEqual(beforeDelete.items.map(card=>card.id).sort(),['awwwards:gone','awwwards:keep']);
      assert.equal(beforeDelete.bySource.collected,2);
      const curation=await call(boss,'/api/collected/design/curation');
      assert.equal(curation.status,200,JSON.stringify(curation.body));
      const removed=await call(boss,'/api/collected/design/curation/delete','POST',{sourceId:'awwwards:gone',baseSeq:curation.body.meta.nextSeq});
      assert.equal(removed.status,200,JSON.stringify(removed.body));
      const designView=await call(boss,'/api/collected/design');
      assert.equal(designView.body.rows.find(row=>row.id==='awwwards:gone').deleted,true);
      const afterDelete=await designDeck();
      assert.deepEqual(afterDelete.items.map(card=>card.id),['awwwards:keep'],'삭제한 줄은 결재판 목록에서 빠진다');
      assert.equal(afterDelete.bySource.collected,1,'삭제한 줄은 total에서도 빠진다');
      assert.equal(afterDelete.totalRemaining,1);
      const all=await call(boss,'/api/ops-quick-decisions');
      assert.ok(!all.body.items.some(card=>card.id==='awwwards:gone'));
      console.log('5pillars wire GA1 GA3 verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const result=await runServerScript(run);
  assert.match(result.stdout,/5pillars wire GA1 GA3 verified/);
});

// ── GA2 실제 회사 서버 HTTP ──

test('GA2 실제 회사 서버 HTTP: 상위 25% 후보가 캐시된 뒤 채널을 보관하면 캐시를 비우지 않아도 승인함에서 빠지고 승인은 거절되며 PC 동기화에도 실리지 않는다',{timeout:120000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-5pillars-wire-hits-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const HOUR=3600000,started=Date.now(),before=hours=>new Date(started-hours*HOUR).toISOString();
    const lookupPosts=new Map();let externalCalls=0;
    const deny=async()=>{externalCalls++;throw new Error('No external calls in this test');};
    const postPerformanceFetch=async input=>{
      const url=new URL(input);
      if(url.origin!=='https://www.googleapis.com'||url.pathname!=='/youtube/v3/videos'){externalCalls++;throw new Error('unexpected lookup');}
      const item=lookupPosts.get(url.searchParams.get('id'));
      return new Response(JSON.stringify({items:item?[item]:[]}),{status:200,headers:{'Content-Type':'application/json'}});
    };
    let app;
    try{
      app=createCompanyApp({dataDir:directory,messengerDataDir:join(directory,'messenger'),port:0,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,
        synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null,collector:deny,contentFetch:deny,postPerformanceFetch});
      const address=await app.start(),base=`http://127.0.0.1:${address.port}`;
      const boss=app.store.createUser({name:'Synthetic boss',email:'wire-hits-boss@example.test',role:'admin'});
      const token=app.store.mint('session',boss.id,{csrfToken:'wire-hits'},20);
      const channel={id:'wire-hits-youtube',platform:'youtube',externalId:'UC'+'w'.repeat(22),displayName:'Synthetic wire channel',active:true,ownerIds:[boss.id]};
      app.store.put('channels',channel.id,channel);app.store.setSecret('channel:'+channel.id,{apiKey:'synthetic-wire-api-key'});
      const request=async(path,input)=>{
        const r=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,...(input===undefined?{}:{Origin:app.origin,'Content-Type':'application/json','X-CSRF-Token':'wire-hits'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
        const type=r.headers.get('content-type')||'';return {status:r.status,data:type.includes('json')?await r.json():await r.text()};
      };
      const post=async(id,hours,metrics)=>{
        const publishedAt=before(hours);
        lookupPosts.set(id,{id,snippet:{channelId:channel.externalId,publishedAt,title:'Synthetic '+id},contentDetails:{duration:'PT30S'}});
        const created=await request('/api/post-performance',{channelId:channel.id,url:'https://www.youtube.com/shorts/'+id,title:'Synthetic '+id,publishedAt,publicationFormat:'youtube-shorts'});
        assert.equal(created.status,201,JSON.stringify(created.data));
        const recorded=await request('/api/post-performance/'+created.data.entry.id+'/checkpoints/72',{metrics,measuredAt:new Date(Date.parse(publishedAt)+72*HOUR).toISOString(),note:'Synthetic historical observation; not real SNS data.'});
        assert.equal(recorded.status,200,JSON.stringify(recorded.data));
        return created.data.entry;
      };
      for(const [i,rate] of [40,50,60,70].entries())await post('wireAAAA00'+i,240-i*24,{views:100+i*10,completionRatePct:rate});
      const target=await post('wireAAAA009',96,{views:300,completionRatePct:95});
      const hitId=`hit:${target.id}`;
      // 승인함을 두 번 열어 후보를 캐시에 올린다
      const opened=await request('/api/ops-approvals');
      assert.equal(opened.status,200,JSON.stringify(opened.data));
      const hit=opened.data.items.find(item=>item.id===hitId);
      assert.ok(hit,JSON.stringify(opened.data.items.map(item=>item.id)));
      assert.equal(hit.status,'pending');
      assert.ok((await request('/api/ops-approvals')).data.items.some(item=>item.id===hitId));
      const deck=await request('/api/ops-quick-decisions?source=ops-approvals');
      assert.ok(deck.data.items.some(item=>item.id===hitId),'결재판에도 후보가 있다');
      // 채널 보관(정본 경로). 캐시는 손대지 않는다.
      const archived=await request(`/api/channels/${channel.id}/archive`,{active:false});
      assert.equal(archived.status,200,JSON.stringify(archived.data));
      assert.equal(app.store.get('channels',channel.id).active,false);
      const reopened=await request('/api/ops-approvals');
      assert.equal(reopened.status,200);
      assert.ok(!reopened.data.items.some(item=>item.id===hitId),'보관한 채널의 후보는 바로 빠진다');
      assert.ok(!(await request('/api/ops-quick-decisions?source=ops-approvals')).data.items.some(item=>item.id===hitId),'결재판에서도 빠진다');
      // 열어 둔 화면의 오래된 지문으로 승인 → 거절
      const decided=await request('/api/ops-approvals/decide',{id:hitId,fingerprint:hit.fingerprint,decision:'approve'});
      assert.ok([404,409].includes(decided.status),`${decided.status} ${JSON.stringify(decided.data)}`);
      const doc=app.store.get('opsHitFollowups',hitId);
      assert.ok(!doc?.decision,'결정이 저장되지 않았다');
      // PC 동기화 응답에도 승인이 실리지 않는다
      const synced=await request('/api/ops-approvals/sync',{version:1,generatedAt:new Date().toISOString(),channel:'workspace',items:[]});
      assert.equal(synced.status,200,JSON.stringify(synced.data));
      assert.ok(Array.isArray(synced.data.pendingDecisions));
      assert.ok(!synced.data.pendingDecisions.some(item=>item.id===hitId||item.kind==='hit-followup'),JSON.stringify(synced.data.pendingDecisions));
      assert.equal(externalCalls,0);
      console.log('5pillars wire GA2 verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const result=await runServerScript(run);
  assert.match(result.stdout,/5pillars wire GA2 verified/);
});

// ── r2(ws-5pillars-wire-r2-20261208) GA1 · GA2 · GA3 ──
// GA1: PC가 받아 가기 전의 승인은 sync 거래 안에서 지금 후보로 살아 있을 때만 내려간다(채널 보관 뒤 유령 승인 금지).
// GA2: recordDecision · scan은 후보를 거래(BEGIN IMMEDIATE) 안에서 계산한다(거래 직전 다른 연결의 커밋도 잡는다).
// GA3: 캐시 열쇠에 studioMedia가 들어가 같은 연결에서 영상 원본만 지워도 후보가 바로 빠진다.

const R2_CHANNEL='wire-r2-channel',R2_MEDIA='wire-r2-media';
function r2Card(entryId='entry-r2'){
  return {entryId,title:'터진 쇼츠',channelName:'SYNK 랩',platform:'youtube',url:'https://www.youtube.com/shorts/wireR2aaaaa',
    format:{id:'youtube-shorts',label:'쇼츠'},status:'ready',observedAt:new Date(NOW-2*DAY).toISOString(),dueAt:new Date(NOW-2*DAY).toISOString(),
    facts:[{id:'views',label:'조회수',value:900,unit:'count',comparison:{status:'ready',median:300,deltaPercent:200,sampleCount:4,standing:{label:'top25',sampleCount:4}}}],
    experiments:[{id:'repeat-format',title:'같은 형식으로 세 편 더',change:'형식과 길이, 도입은 그대로',measure:'72시간 숫자를 같은 방식으로 남겨요'}]};
}
// 성과 학습 대역: 실제 저장소에서 채널 보관과 게시 묶음 영상 원본(studioMedia)을 읽어 카드를 정한다.
// 채널이 보관되면 카드가 없고, 영상 원본이 없으면 형식을 확정하지 못해 repeat-format 실험이 빠진다.
function r2Learning(store){
  return {calls:0,fail:null,workspace(){
    this.calls++;
    if(this.fail)throw this.fail;
    if(store.get('channels',R2_CHANNEL)?.active!==true)return {cards:[]};
    const card=r2Card();
    if(!store.get('studioMedia',R2_MEDIA))return {cards:[{...card,format:null,experiments:[]}]};
    return {cards:[card]};
  }};
}
function r2Fixture(t){
  const fx=storeFixture(t),{store}=fx;
  store.put('channels',R2_CHANNEL,{id:R2_CHANNEL,platform:'youtube',active:true});
  store.put('studioMedia',R2_MEDIA,{id:R2_MEDIA,productionId:'wire-r2-production',publicationPackageId:'wire-r2-package'});
  const learning=r2Learning(store);
  const hits=createHitFollowupService({store,publicationLearning:learning,clock:()=>NOW});
  const admin=store.createUser({email:`wire-r2-${Math.random().toString(16).slice(2)}@example.test`,name:'Admin',role:'admin'});
  return {...fx,learning,hits,admin};
}
const archiveChannel=(store,active=false)=>store.put('channels',R2_CHANNEL,{...store.get('channels',R2_CHANNEL),active});

test('r2 GA1 서비스: 미전달 승인은 채널 보관 뒤 pendingDecisions에 실리지 않고 dispatchedAt도 찍히지 않으며, markDispatched면 정리되고 false면 저장소를 건드리지 않는다',t=>{
  const {store,hits,admin,learning}=r2Fixture(t);
  const [item]=hits.candidates(admin);
  assert.equal(item.id,'hit:entry-r2');
  assert.equal(hits.recordDecision(admin,{id:item.id,fingerprint:item.fingerprint},{decision:'approve'}).ok,true);
  assert.equal(store.get(HIT_FOLLOWUP_KIND,item.id).decision.dispatchedAt,null);
  archiveChannel(store);
  // markDispatched:false는 제외만 하고 저장소를 쓰지 않는다
  const before=JSON.stringify(store.get(HIT_FOLLOWUP_KIND,item.id));
  assert.deepEqual(hits.pendingDecisions(admin,{markDispatched:false}),[]);
  assert.equal(JSON.stringify(store.get(HIT_FOLLOWUP_KIND,item.id)),before,'조회 전용은 저장소를 건드리지 않는다');
  // 동기화 전 취소는 정상 동작한다
  assert.deepEqual(hits.cancelDecision(admin,item.id),{ok:true,cancelled:true});
  assert.equal(store.get(HIT_FOLLOWUP_KIND,item.id).decision,null);
  // 채널을 잠깐 되살려 다시 승인 → 다시 보관 → markDispatched 동기화
  archiveChannel(store,true);
  const again=hits.candidates(admin)[0];
  hits.recordDecision(admin,{id:again.id,fingerprint:again.fingerprint},{decision:'approve'});
  archiveChannel(store);
  assert.deepEqual(hits.pendingDecisions(admin,{markDispatched:true}),[],'보관된 채널의 승인은 내려가지 않는다');
  const cleared=store.get(HIT_FOLLOWUP_KIND,item.id);
  assert.equal(cleared.decision,null,'유령 승인은 정리된다');
  assert.equal(cleared.status,'pending');
  assert.equal(cleared.updatedAt,new Date(NOW).toISOString());
  // 채널을 복원해도 예전 승인이 저절로 내려가지 않는다
  archiveChannel(store,true);
  assert.deepEqual(hits.pendingDecisions(admin,{markDispatched:true}),[]);
  assert.equal(hits.candidates(admin)[0].pendingDecision,null);

  // 반려(reject)와 이미 내려간 승인의 재전송은 예전처럼 유지된다
  const live=hits.candidates(admin)[0];
  hits.recordDecision(admin,{id:live.id,fingerprint:live.fingerprint},{decision:'reject'});
  archiveChannel(store);
  const rejected=hits.pendingDecisions(admin,{markDispatched:true});
  assert.deepEqual(rejected.map(row=>[row.id,row.decision]),[[item.id,'reject']]);
  assert.equal(store.get(HIT_FOLLOWUP_KIND,item.id).decision.dispatchedAt,new Date(NOW).toISOString());
  store.put(HIT_FOLLOWUP_KIND,item.id,{...store.get(HIT_FOLLOWUP_KIND,item.id),decision:{...store.get(HIT_FOLLOWUP_KIND,item.id).decision,decision:'approve'}});
  const calls=learning.calls;
  assert.deepEqual(hits.pendingDecisions(admin,{markDispatched:true}).map(row=>[row.id,row.decision]),[[item.id,'approve']],'이미 내려간 승인은 계속 재전송한다');
  assert.equal(learning.calls,calls,'미전달 승인이 없으면 후보를 계산하지 않는다');
});

test('r2 GA1 서비스: 후보 계산이 일시 실패하면 미전달 승인만 이번 응답에서 건너뛰고 결정은 남기며, 401 · 403은 그대로 던진다',t=>{
  const {store,hits,admin,learning}=r2Fixture(t);
  const [item]=hits.candidates(admin);
  hits.recordDecision(admin,{id:item.id,fingerprint:item.fingerprint},{decision:'approve'});
  // 다른 문서(반려, 미전달)는 그대로 내려간다
  store.put(HIT_FOLLOWUP_KIND,'hit:other',{id:'hit:other',entryId:'other',status:'pending',fingerprint:'f',
    decision:{decisionId:'00000000-0000-4000-8000-000000000001',decision:'reject',feedback:'',decidedAt:new Date(NOW-1000).toISOString(),decidedBy:admin.id,dispatchedAt:null}});
  learning.fail=Object.assign(new Error('성과 학습 일시 오류'),{status:500});
  hits.clearCache();
  const out=hits.pendingDecisions(admin,{markDispatched:true});
  assert.deepEqual(out.map(row=>row.id),['hit:other']);
  const kept=store.get(HIT_FOLLOWUP_KIND,item.id).decision;
  assert.equal(kept.decision,'approve','결정은 지우지 않는다');
  assert.equal(kept.dispatchedAt,null,'dispatchedAt도 찍지 않는다');
  for(const status of [401,403]){
    learning.fail=Object.assign(new Error('권한'),{status});
    assert.throws(()=>hits.pendingDecisions(admin,{markDispatched:true}),{status});
  }
  // 복구 뒤에는 다시 내려간다
  learning.fail=null;
  const recovered=hits.pendingDecisions(admin,{markDispatched:true});
  assert.ok(recovered.some(row=>row.id===item.id&&row.decision==='approve'));
  assert.equal(store.get(HIT_FOLLOWUP_KIND,item.id).decision.dispatchedAt,new Date(NOW).toISOString());
});

test('r2 GA2 서비스: 캐시 히트 직후 거래 시작 직전에 다른 SQLite 연결이 채널 보관을 커밋하면 recordDecision은 409 SYNK_OPS_CHANGED로 거절하고 승인을 저장하지 않는다',t=>{
  const {directory,store,hits,admin,learning}=r2Fixture(t);
  const [item]=hits.candidates(admin);
  hits.candidates(admin);
  const calls=learning.calls;
  // 거래 경계에 다른 연결(new Store)의 커밋을 끼워 넣는다
  const original=store.transaction;
  let injected=0;
  store.transaction=function(fn){
    if(!injected++){
      const other=new Store(directory);
      try{other.put('channels',R2_CHANNEL,{...other.get('channels',R2_CHANNEL),active:false});}finally{other.close();}
    }
    return original.call(this,fn);
  };
  t.after(()=>{store.transaction=original;});
  assert.throws(()=>hits.recordDecision(admin,{id:item.id,fingerprint:item.fingerprint},{decision:'approve'}),{status:409,code:'SYNK_OPS_CHANGED'});
  assert.equal(injected,1);
  assert.ok(learning.calls>calls,'거래 안에서 바뀐 data_version을 보고 후보를 다시 계산한다');
  assert.equal(store.get('channels',R2_CHANNEL).active,false);
  assert.ok(!store.get(HIT_FOLLOWUP_KIND,item.id)?.decision,'승인이 저장되지 않았다');
  store.transaction=original;

  // scan도 같은 거래 경계에서 확인한다(r3 GA2): 채널을 되살려 후보를 캐시에 올린 뒤, 거래 시작 직전에 다른 연결이 보관을 커밋한다.
  // 후보를 거래 밖에서 계산하던 예전 코드라면 살아 있는 채널로 보고 문서를 굳혔을 것이다.
  archiveChannel(store,true);
  assert.equal(hits.candidates(admin)[0]?.id,item.id,'채널이 살아 있으면 다시 후보다');
  let scanInjected=0;
  store.transaction=function(fn){
    if(!scanInjected++){
      const other=new Store(directory);
      try{other.put('channels',R2_CHANNEL,{...other.get('channels',R2_CHANNEL),active:false});}finally{other.close();}
    }
    return original.call(this,fn);
  };
  const scanned=hits.scan(admin);
  store.transaction=original;
  assert.equal(scanInjected,1,'scan도 거래 경계를 지난다');
  assert.equal(store.get('channels',R2_CHANNEL).active,false);
  assert.equal(scanned.created,0,'보관된 채널의 후보는 굳히지 않는다');
  assert.equal(scanned.pending,0);
  assert.deepEqual(scanned.items,[]);
  assert.equal(store.get(HIT_FOLLOWUP_KIND,item.id),null,'후보 문서가 저장되지 않았다');
});

// ── r3(ws-5pillars-wire-r3-20261208) GA1 ──
// 승인 뒤 첫 PC 동기화 전에 관측 30일 창이 지나도, 후보 판정(채널 · 영상 원본 · repeat-format)이 살아 있으면 승인을 지우지 않고 내려보낸다.
// 채널 보관 · studioMedia 삭제로 후보가 빠졌으면 30일이 지났어도 예전처럼 막고 정리한다.
function r3WindowFixture(t){
  const fx=storeFixture(t),{store}=fx;
  store.put('channels',R2_CHANNEL,{id:R2_CHANNEL,platform:'youtube',active:true});
  store.put('studioMedia',R2_MEDIA,{id:R2_MEDIA,productionId:'wire-r2-production',publicationPackageId:'wire-r2-package'});
  const learning=r2Learning(store);
  const observedAt=Date.parse(r2Card().observedAt);
  const clock={now:observedAt+30*DAY-60000};
  const hits=createHitFollowupService({store,publicationLearning:learning,clock:()=>clock.now});
  const admin=store.createUser({email:`wire-r3-${Math.random().toString(16).slice(2)}@example.test`,name:'Admin',role:'admin'});
  // 관측 30일 1분 전에 승인
  const [item]=hits.candidates(admin);
  assert.equal(item?.id,'hit:entry-r2','관측 30일 1분 전에는 아직 후보다');
  assert.equal(hits.recordDecision(admin,{id:item.id,fingerprint:item.fingerprint},{decision:'approve'}).ok,true);
  // 2분 전진: 관측 30일 1분 경과
  clock.now+=2*60000;
  assert.deepEqual(hits.candidates(admin),[],'30일 창이 지나 새 후보로는 보이지 않는다');
  return {...fx,learning,hits,admin,clock,item};
}

test('r3 GA1 서비스: 관측 30일 1분 전에 승인하고 30일 1분 뒤 첫 PC 동기화가 돌아도 채널이 살아 있으면 승인을 지우지 않고 내려보낸다',t=>{
  const {store,hits,admin,clock,item}=r3WindowFixture(t);
  const before=JSON.stringify(store.get(HIT_FOLLOWUP_KIND,item.id));
  const peek=hits.pendingDecisions(admin,{markDispatched:false});
  assert.deepEqual(peek.map(row=>[row.id,row.decision]),[[item.id,'approve']],'조회 전용에도 실린다');
  assert.equal(JSON.stringify(store.get(HIT_FOLLOWUP_KIND,item.id)),before,'조회 전용은 저장소를 건드리지 않는다');
  const out=hits.pendingDecisions(admin,{markDispatched:true});
  assert.deepEqual(out.map(row=>[row.id,row.decision]),[[item.id,'approve']],'승인이 PC로 내려간다');
  const saved=store.get(HIT_FOLLOWUP_KIND,item.id);
  assert.equal(saved.decision.decision,'approve','승인이 지워지지 않는다');
  assert.equal(saved.decision.dispatchedAt,new Date(clock.now).toISOString(),'dispatchedAt이 찍힌다');
  assert.equal(out[0].decisionId,saved.decision.decisionId);
  // ACK로 정상 확정된다
  assert.deepEqual(hits.applyAck(admin,[saved.decision.decisionId]).acked.map(row=>row.status),['done']);
});

test('r3 GA1 서비스: 30일 창이 지난 뒤에도 채널 보관 · studioMedia 삭제로 후보가 빠졌으면 미전달 승인은 내려가지 않고 정리된다',t=>{
  for(const [label,drop] of [['채널 보관',store=>archiveChannel(store)],['studioMedia 삭제',store=>store.remove('studioMedia',R2_MEDIA)]]){
    const {store,hits,admin,item}=r3WindowFixture(t);
    drop(store);
    const before=JSON.stringify(store.get(HIT_FOLLOWUP_KIND,item.id));
    assert.deepEqual(hits.pendingDecisions(admin,{markDispatched:false}),[],`${label}: 조회 전용에도 싣지 않는다`);
    assert.equal(JSON.stringify(store.get(HIT_FOLLOWUP_KIND,item.id)),before,`${label}: 조회 전용은 저장소를 건드리지 않는다`);
    assert.deepEqual(hits.pendingDecisions(admin,{markDispatched:true}),[],`${label}: 승인이 내려가지 않는다`);
    const cleared=store.get(HIT_FOLLOWUP_KIND,item.id);
    assert.equal(cleared.decision,null,`${label}: 미전달 승인은 정리된다`);
    assert.equal(cleared.status,'pending');
  }
});

test('r2 GA3 서비스: 같은 연결에서 게시 묶음의 studioMedia 원본만 지워도 캐시가 풀려 후보가 승인함과 승인 요청에서 바로 빠진다',t=>{
  const {store,hits,admin,learning}=r2Fixture(t);
  const [item]=hits.candidates(admin);
  assert.ok(hits.workspaceItems(admin).some(row=>row.id===item.id));
  const calls=learning.calls;
  hits.candidates(admin);
  assert.equal(learning.calls,calls,'바뀐 것이 없으면 캐시를 쓴다');
  store.remove('studioMedia',R2_MEDIA);
  assert.deepEqual(hits.candidates(admin),[],'영상 원본이 사라지면 형식을 확정하지 못해 후보에서 빠진다');
  assert.equal(learning.calls,calls+1,'studioMedia 변경은 캐시를 푼다');
  assert.ok(!hits.workspaceItems(admin).some(row=>row.id===item.id),'승인함에서도 빠진다');
  assert.throws(()=>hits.recordDecision(admin,{id:item.id,fingerprint:item.fingerprint},{decision:'approve'}),{status:409,code:'SYNK_OPS_CHANGED'});
  assert.ok(!store.get(HIT_FOLLOWUP_KIND,item.id)?.decision);
});

test('r2 GA1 실제 회사 서버 HTTP: 후속 3편을 승인한 뒤 PC가 받아 가기 전에 채널을 보관하면 sync 응답에 승인이 실리지 않고 dispatchedAt 없이 결정이 정리된다',{timeout:120000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-5pillars-wire-r2-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const HOUR=3600000,started=Date.now(),before=hours=>new Date(started-hours*HOUR).toISOString();
    const lookupPosts=new Map();let externalCalls=0;
    const deny=async()=>{externalCalls++;throw new Error('No external calls in this test');};
    const postPerformanceFetch=async input=>{
      const url=new URL(input);
      if(url.origin!=='https://www.googleapis.com'||url.pathname!=='/youtube/v3/videos'){externalCalls++;throw new Error('unexpected lookup');}
      const item=lookupPosts.get(url.searchParams.get('id'));
      return new Response(JSON.stringify({items:item?[item]:[]}),{status:200,headers:{'Content-Type':'application/json'}});
    };
    let app;
    try{
      app=createCompanyApp({dataDir:directory,messengerDataDir:join(directory,'messenger'),port:0,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,
        synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null,collector:deny,contentFetch:deny,postPerformanceFetch});
      const address=await app.start(),base=`http://127.0.0.1:${address.port}`;
      const boss=app.store.createUser({name:'Synthetic boss',email:'wire-r2-boss@example.test',role:'admin'});
      const token=app.store.mint('session',boss.id,{csrfToken:'wire-r2'},20);
      const channel={id:'wire-r2-youtube',platform:'youtube',externalId:'UC'+'r'.repeat(22),displayName:'Synthetic r2 channel',active:true,ownerIds:[boss.id]};
      app.store.put('channels',channel.id,channel);app.store.setSecret('channel:'+channel.id,{apiKey:'synthetic-r2-api-key'});
      const request=async(path,input)=>{
        const r=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,...(input===undefined?{}:{Origin:app.origin,'Content-Type':'application/json','X-CSRF-Token':'wire-r2'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
        const type=r.headers.get('content-type')||'';return {status:r.status,data:type.includes('json')?await r.json():await r.text()};
      };
      const post=async(id,hours,metrics)=>{
        const publishedAt=before(hours);
        lookupPosts.set(id,{id,snippet:{channelId:channel.externalId,publishedAt,title:'Synthetic '+id},contentDetails:{duration:'PT30S'}});
        const created=await request('/api/post-performance',{channelId:channel.id,url:'https://www.youtube.com/shorts/'+id,title:'Synthetic '+id,publishedAt,publicationFormat:'youtube-shorts'});
        assert.equal(created.status,201,JSON.stringify(created.data));
        const recorded=await request('/api/post-performance/'+created.data.entry.id+'/checkpoints/72',{metrics,measuredAt:new Date(Date.parse(publishedAt)+72*HOUR).toISOString(),note:'Synthetic historical observation; not real SNS data.'});
        assert.equal(recorded.status,200,JSON.stringify(recorded.data));
        return created.data.entry;
      };
      for(const [i,rate] of [40,50,60,70].entries())await post('wireRRRR00'+i,240-i*24,{views:100+i*10,completionRatePct:rate});
      const target=await post('wireRRRR009',96,{views:300,completionRatePct:95});
      const hitId=`hit:${target.id}`;
      const sync=pull=>request('/api/ops-approvals/sync',{version:1,generatedAt:new Date(Date.now()+(sync.n=(sync.n||0)+1)).toISOString(),channel:'workspace',items:[],...(pull===false?{pullDecisions:false}:{})});
      const opened=await request('/api/ops-approvals');
      const hit=opened.data.items.find(item=>item.id===hitId);
      assert.ok(hit,JSON.stringify(opened.data.items.map(item=>item.id)));
      // 동기화 전 승인 → 취소는 정상 동작한다
      const first=await request('/api/ops-approvals/decide',{id:hitId,fingerprint:hit.fingerprint,decision:'approve'});
      assert.equal(first.status,200,JSON.stringify(first.data));
      const cancelled=await request('/api/ops-approvals/cancel',{id:hitId,decisionId:first.data.decision.decisionId});
      assert.equal(cancelled.status,200,JSON.stringify(cancelled.data));
      assert.equal(app.store.get('opsHitFollowups',hitId).decision,null);
      // 다시 승인한 뒤 PC가 받아 가기 전에 채널 보관
      const decided=await request('/api/ops-approvals/decide',{id:hitId,fingerprint:hit.fingerprint,decision:'approve'});
      assert.equal(decided.status,200,JSON.stringify(decided.data));
      assert.equal(app.store.get('opsHitFollowups',hitId).decision.dispatchedAt,null);
      const archived=await request(`/api/channels/${channel.id}/archive`,{active:false});
      assert.equal(archived.status,200,JSON.stringify(archived.data));
      // ACK 확인 전용 동기화는 결정을 건드리지 않는다
      const ackOnly=await sync(false);
      assert.equal(ackOnly.status,200,JSON.stringify(ackOnly.data));
      assert.equal(app.store.get('opsHitFollowups',hitId).decision.decision,'approve');
      // 결정을 받아 가는 동기화: 승인이 실리지 않고 dispatchedAt 없이 정리된다
      const synced=await sync();
      assert.equal(synced.status,200,JSON.stringify(synced.data));
      assert.ok(!synced.data.pendingDecisions.some(item=>item.id===hitId||item.kind==='hit-followup'),JSON.stringify(synced.data.pendingDecisions));
      const doc=app.store.get('opsHitFollowups',hitId);
      assert.equal(doc.decision,null,'유령 승인이 정리된다');
      assert.equal(doc.status,'pending');
      // 채널을 복원해도 예전 승인이 PC 후속 대기열로 넘어가지 않는다
      assert.equal((await request(`/api/channels/${channel.id}/archive`,{active:true})).status,200);
      const restored=await sync();
      assert.ok(!restored.data.pendingDecisions.some(item=>item.kind==='hit-followup'),JSON.stringify(restored.data.pendingDecisions));
      const back=(await request('/api/ops-approvals')).data.items.find(item=>item.id===hitId);
      assert.ok(back,'복원한 채널의 후보는 다시 보인다');
      assert.equal(back.pendingDecision,null,'다시 결정해야 한다');
      assert.equal(externalCalls,0);
      console.log('5pillars wire r2 GA1 verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const result=await runServerScript(run);
  assert.match(result.stdout,/5pillars wire r2 GA1 verified/);
});
