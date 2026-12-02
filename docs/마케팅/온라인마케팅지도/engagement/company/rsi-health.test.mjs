import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {Store} from './store.mjs';
import {createRsiHealthService,rsiHealthSnapshotInput,rsiDecisionKey,RSI_KINDS,RSI_LIMITS,RSI_PC_PATH,RSI_SECRET,RSI_UPLOAD_TOKEN_PURPOSE,RSI_UPLOAD_TOKEN_MINUTES} from './rsi-health.mjs';
import {createRsiHealthRoutes} from './rsi-health-routes.mjs';

const ORIGIN='https://workspace.example.test';
const sha256=value=>createHash('sha256').update(value).digest('hex');
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-rsi-health-')),store=new Store(directory);
  let now=Date.parse('2026-12-02T05:00:00.000Z');
  const service=createRsiHealthService({store,clock:()=>new Date(now).toISOString()});
  const admin=store.createUser({email:'admin@example.test',name:'Admin',role:'admin'}),robot=store.createUser({email:'robot@example.test',name:'Automation',role:'admin'}),member=store.createUser({email:'member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,robot,member,advance:ms=>{now+=ms;},iso:()=>new Date(now).toISOString()};
}
const proposal=(over={})=>({id:'a1b2c3d4e5f60718',area:'지침',title:'docs/AI_운영원칙.md 분할 및 압축',gain:'핵심 문서가 짧아져 AI가 규칙을 빠뜨리지 않고 따라요.',
  evidence:'41,000자(상한 105%)',question:'이 재설계를 진행할까요?',source:'계기판',seenAt:'2026-12-02',...over});
const board=(generatedAt,over={})=>({version:1,generatedAt,status:'정상',pauseReason:'',latestDate:'2026-12-02',
  metrics:{finish:{bloatedDocs:2,staleSpots:120},quality:{firstPassRate:72,slipAfterBlock:1},picks:{hitRate:64,collectIssues:0},speed:{gateMisses:3,reviewChains:null}},
  trend:[{date:'2026-12-02',staleSpots:120,bloatedDocs:2,firstPassRate:72,hitRate:64},{date:'2026-12-01',staleSpots:130,bloatedDocs:2,firstPassRate:70,hitRate:null}],
  candidates:[{path:'docs/현장노트/AI_CLI.md',expired:2,stale:1,broken:0,duplicate:1}],
  proposals:[proposal(),proposal({id:'run-202612020340-1',area:'제안',title:'반복 재검수 사슬 원인 점검',source:'실행',evidence:'https://example.test/report 참고'})],
  runs:[{id:'202612020340-abcdef',date:'2026-12-02',state:'올림',files:['docs/현장노트/AI_CLI.md'],commit:'0123abcd',summary:'만료된 한시 규칙 두 줄을 정리했어요.',lesson:''}],
  lessons:[{date:'2026-11-28',files:['docs/현장노트/git_줄끝_잠금.md'],reason:'7일 뒤 넘김이 늘어 되돌렸어요.',commit:'89abcdef'}],...over});
const push=(f,input,who=f.robot)=>f.service.snapshot(who,input);
const NO_TOKEN={configured:false,issuedAt:null,expiresAt:null};

test('snapshot validation keeps exact keys, real days, bounded lists and refuses PC paths and secrets',()=>{
  const ok=rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z'));
  assert.deepEqual(ok.body.trend.map(r=>r.date),['2026-12-01','2026-12-02'],'trend is sorted by day');
  assert.equal(ok.body.proposals[1].evidence,'https://example.test/report 참고','web links are not PC paths');
  const bad=(over,label)=>assert.throws(()=>rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z',over)),{status:400,code:'SYNK_RSI_HEALTH_INVALID'},label);
  assert.throws(()=>rsiHealthSnapshotInput({...board('2026-12-02T05:00:00.000Z'),extra:1}),{code:'SYNK_RSI_HEALTH_INVALID'});
  const {lessons:_drop,...missing}=board('2026-12-02T05:00:00.000Z');
  assert.throws(()=>rsiHealthSnapshotInput(missing),{code:'SYNK_RSI_HEALTH_INVALID'});
  bad({version:2},'version');bad({status:'좋음'},'status');bad({latestDate:'2026-02-30'},'unreal day');
  bad({metrics:{finish:{bloatedDocs:2,staleSpots:120},quality:{firstPassRate:101,slipAfterBlock:1},picks:{hitRate:1,collectIssues:0},speed:{gateMisses:0,reviewChains:0}}},'percent over 100');
  bad({metrics:{finish:{bloatedDocs:-1,staleSpots:0},quality:{firstPassRate:1,slipAfterBlock:1},picks:{hitRate:1,collectIssues:0},speed:{gateMisses:0,reviewChains:0}}},'negative count');
  bad({metrics:{finish:{bloatedDocs:'2',staleSpots:0},quality:{firstPassRate:1,slipAfterBlock:1},picks:{hitRate:1,collectIssues:0},speed:{gateMisses:0,reviewChains:0}}},'string count');
  bad({trend:Array.from({length:RSI_LIMITS.trend+1},(_,i)=>({date:`2026-10-${String(i+1).padStart(2,'0')}`,staleSpots:1,bloatedDocs:1,firstPassRate:1,hitRate:1}))},'trend cap');
  bad({trend:[{date:'2026-12-01',staleSpots:1,bloatedDocs:1,firstPassRate:1,hitRate:1},{date:'2026-12-01',staleSpots:2,bloatedDocs:1,firstPassRate:1,hitRate:1}]},'one day once');
  bad({candidates:Array.from({length:RSI_LIMITS.candidates+1},(_,i)=>({path:`docs/a${i}.md`,expired:1,stale:0,broken:0,duplicate:0}))},'candidate cap');
  bad({proposals:Array.from({length:RSI_LIMITS.proposals+1},(_,i)=>proposal({id:'prop'+i}))},'proposal cap');
  assert.equal(rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z',{proposals:Array.from({length:RSI_LIMITS.proposals},(_,i)=>proposal({id:'prop'+i}))})).body.proposals.length,RSI_LIMITS.proposals,'the cap itself is fine');
  bad({proposals:[proposal(),proposal()]},'one id once');
  bad({proposals:[proposal({id:'has space'})]},'id shape');
  // 제안 id: 공식 해시나 4~64자의 영문 · 숫자 · 콜론 · 밑줄 · 붙임표. 마침표, 짧은 이름, 객체 열쇠 이름, 키처럼 보이는 id는 받지 않는다
  for(const id of ['a.b.c.d','abc','x'.repeat(65),'__proto__','constructor','prototype','sk-ant-api03-ABCDEFGHIJKLMNOPQRST','ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ12','AKIAABCDEFGHIJKLMNOP','AIzaABCDEFGHIJKLMNOPQRSTUVWXYZ0123456','xoxb-1234567890-abcdef','token:abcdef'])
    bad({proposals:[proposal({id})]},'proposal id '+id);
  // 실행 id는 자기개선.js가 짓는 꼴 하나다
  const run=(over={})=>({id:'202612010340-a1b2c3',date:'2026-12-01',state:'올림',files:[],commit:'',summary:'',lesson:'',...over});
  assert.equal(rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z',{runs:[run()]})).body.runs[0].id,'202612010340-a1b2c3');
  for(const id of ['r1','run-202612020340-1','202612010340-A1B2C3','20261201034-a1b2c3','202612010340-a1b2c3d','sk-ant-api03-ABCDEFGHIJKLMNOPQRST'])
    bad({runs:[run({id})]},'run id '+id);
  bad({proposals:[proposal({source:'남'})]},'source');
  bad({proposals:[proposal({title:'   '})]},'empty title');
  bad({proposals:[proposal({title:'두\n줄'})]},'line break');
  bad({proposals:[proposal({gain:'벨\u0007'})]},'control');
  bad({proposals:[proposal({title:'x\uD800'})]},'lone surrogate');
  bad({runs:Array.from({length:RSI_LIMITS.runs+1},(_,i)=>run({id:`202612010340-${String(i).padStart(6,'0')}`}))},'run cap');
  bad({runs:[run({commit:'xyz'})]},'commit shape');
  bad({lessons:Array.from({length:RSI_LIMITS.lessons+1},()=>({date:'2026-12-01',files:[],reason:'',commit:''}))},'lesson cap');
  // PC 절대 경로는 어느 칸에서도 받지 않는다
  for(const path of ['C:/Users/someone/a.md','D:\\SYNK\\a.md','/home/someone/a.md','../a.md','docs/../a.md','docs\\a.md','/docs/a.md','docs//a.md'])
    bad({candidates:[{path,expired:1,stale:0,broken:0,duplicate:0}]},'candidate '+path);
  for(const summary of ['C:\\Users\\someone\\AppData\\Local\\synk\\rsi 를 읽음','D:/SYNK-worktrees/x 에서 고침','\\\\nas\\share\\x 정리','%LOCALAPPDATA%\\synk 확인','~/synk 폴더','열기 /Users/someone/x'])
    bad({runs:[run({summary})]},'summary '+summary);
  // 이메일 · 키 · 토큰처럼 보이는 글도 받지 않는다
  for(const reason of ['someone@example.com 에게 알림','user@example.com','sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV','ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ12','password: hunter2','비밀번호: 1234'])
    bad({lessons:[{date:'2026-12-01',files:[],reason,commit:''}]},'secret '+reason);
  bad({pauseReason:'C:\\Users\\someone\\멈춤.json'},'pause reason path');
  // 꾸러미@판 표기는 이메일이 아니다
  for(const reason of ['node@22.11.0 으로 올림','eslint@9.15.0 규칙을 따름','@playwright/test@1.49.0 시험 통과']){
    assert.equal(RSI_SECRET.test(reason),false,reason);
    assert.equal(rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z',{lessons:[{date:'2026-12-01',files:[],reason,commit:''}]})).body.lessons[0].reason,reason);
  }
});

test('only admins read or write and an empty board says so',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.view(f.member),{status:403,code:'SYNK_RSI_HEALTH_ADMIN'});
  assert.throws(()=>f.service.view(null),{status:401});
  assert.throws(()=>push(f,board(f.iso()),f.member),{status:403});
  assert.throws(()=>f.service.decide(f.member,{id:'a1b2c3d4e5f60718',status:'승인'}),{status:403});
  for(const name of ['issueUploadToken','revokeUploadToken']){
    assert.throws(()=>f.service[name](f.member),{status:403,code:'SYNK_RSI_HEALTH_ADMIN'},name);
    assert.throws(()=>f.service[name](null),{status:401,code:'SYNK_RSI_HEALTH_LOGIN'},name);
  }
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM tokens WHERE purpose=?').get(RSI_UPLOAD_TOKEN_PURPOSE).n,0,'a refused issue stores nothing');
  assert.deepEqual(f.service.view(f.admin),{ready:false,generatedAt:null,receivedAt:null,status:null,pauseReason:'',latestDate:null,metrics:null,
    trend:[],candidates:[],proposals:[],runs:[],lessons:[],undecided:0,canDecide:false,decisions:{},uploadToken:NO_TOKEN});
});

test('a snapshot replaces the board, an older or same-time different board never overwrites it, and the time-only resend keeps content',t=>{
  const f=fixture(t);
  const first=push(f,board(f.iso()));
  assert.deepEqual([first.stored,first.changed,first.receivedAt,first.decisions],[true,true,f.iso(),[]]);
  const early=f.iso();f.advance(60000);
  const second=push(f,board(f.iso(),{status:'주의',pauseReason:'최근 7일 안에 자동 되돌림 기록이 있어요'}));
  assert.equal(second.changed,true);
  let seen=f.service.view(f.admin);
  assert.deepEqual([seen.ready,seen.status,seen.pauseReason,seen.undecided],[true,'주의','최근 7일 안에 자동 되돌림 기록이 있어요',2]);
  assert.deepEqual(seen.metrics.speed,{gateMisses:3,reviewChains:null});
  // 역행: 먼저 만든 판은 받지 않고 최신 판을 그대로 둔다
  const back=push(f,board(early,{status:'정상'}));
  assert.deepEqual([back.stored,back.changed],[false,false]);
  assert.equal(f.service.view(f.admin).status,'주의');
  // 같은 시각인데 내용이 다른 판도 받지 않는다
  const sameTime=f.store.get(RSI_KINDS.snapshot,'snapshot').generatedAt;
  assert.equal(push(f,board(sameTime,{status:'멈춤'})).stored,false);
  assert.equal(f.service.view(f.admin).status,'주의');
  // 시각만 바뀐 같은 내용은 받은 때만 새로 적는다
  f.advance(60000);
  const again=push(f,board(f.iso(),{status:'주의',pauseReason:'최근 7일 안에 자동 되돌림 기록이 있어요'}));
  assert.deepEqual([again.stored,again.changed],[true,false]);
  assert.equal(f.service.view(f.admin).receivedAt,f.iso());
  assert.throws(()=>push(f,board(new Date(Date.parse(f.iso())+RSI_LIMITS.futureSkewMs+60000).toISOString())),{code:'SYNK_RSI_HEALTH_INVALID'},'no boards from the future');
  // 저장된 판에 PC 경로나 비밀값이 없다
  const stored=JSON.stringify(f.store.get(RSI_KINDS.snapshot,'snapshot'));
  assert.equal(RSI_PC_PATH.test(stored)||RSI_SECRET.test(stored),false);
});

test('a person decides, notes and clears, and the PC gets every decision back',t=>{
  const f=fixture(t);
  push(f,board(f.iso()));
  assert.equal(f.service.view(f.admin).canDecide,true,'any admin session decides once a board is in');
  const decided=f.service.decide(f.admin,{id:'a1b2c3d4e5f60718',status:'안 함',note:'  문서를 나누면 링크가 깨져요  '});
  assert.deepEqual(decided.proposals[0].decision,{status:'안 함',note:'문서를 나누면 링크가 깨져요',decidedAt:f.iso(),noteUpdatedAt:f.iso()});
  assert.equal(decided.undecided,1);
  assert.deepEqual(decided.decisions,{a1b2c3d4e5f60718:{status:'안 함',note:'문서를 나누면 링크가 깨져요',decidedAt:f.iso(),noteUpdatedAt:f.iso()}});
  // 판단 문서의 열쇠는 제안 id의 sha256 앞 40자다
  assert.equal(rsiDecisionKey('a1b2c3d4e5f60718'),createHash('sha256').update('a1b2c3d4e5f60718').digest('hex').slice(0,40));
  assert.equal(f.store.get(RSI_KINDS.decision,rsiDecisionKey('a1b2c3d4e5f60718')).decidedBy,f.admin.id);
  f.service.decide(f.admin,{id:'run-202612020340-1',status:'승인'});
  // 제안이 다음 판에서 빠져도 판단은 남고 PC가 받아 간다
  f.advance(1000);
  const next=push(f,board(f.iso(),{proposals:[]}));
  assert.deepEqual(next.decisions.map(d=>[d.id,d.status]).sort(),[['a1b2c3d4e5f60718','안 함'],['run-202612020340-1','승인']]);
  // 판에 없는 제안은 새로 고를 수 없고, 저장된 판단은 지울 수 있다
  assert.throws(()=>f.service.decide(f.admin,{id:'a1b2c3d4e5f60718',status:'보류'}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
  assert.throws(()=>f.service.decide(f.admin,{id:'never-seen',status:''}),{status:409},'clearing needs a stored decision or a proposal on the board');
  assert.equal(f.service.decide(f.admin,{id:'a1b2c3d4e5f60718',status:''}).decisions.a1b2c3d4e5f60718,undefined);
  assert.equal(f.store.get(RSI_KINDS.decision,rsiDecisionKey('a1b2c3d4e5f60718')),null);
  // 잘못된 본문
  f.advance(1000);push(f,board(f.iso()));
  for(const input of [{id:'a1b2c3d4e5f60718',status:'좋음'},{id:'a1b2c3d4e5f60718',status:'보류',extra:1},{id:'a1b2c3d4e5f60718'},{id:'a b',status:'보류'},
    {id:'a1b2c3d4e5f60718',status:'보류',note:'x'.repeat(RSI_LIMITS.note+1)},{id:'a1b2c3d4e5f60718',status:'보류',note:'C:\\Users\\someone\\메모'},[],
    {id:'__proto__',status:'보류'},{id:'sk-ant-api03-ABCDEFGHIJKLMNOPQRST',status:''},{id:'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ12',note:'메모'},{id:'a.b.c.d',status:''},
    {id:'a1b2c3d4e5f60718',status:'보류',expectedDecidedAt:'어제'},{id:'a1b2c3d4e5f60718',status:'보류',expectedDecidedAt:1764651600000},
    {id:'a1b2c3d4e5f60718',status:'보류',expectedDecidedAt:'2026-02-30T00:00:00.000Z'},{id:'a1b2c3d4e5f60718',note:'메모',expectedDecidedAt:''},
    {id:'a1b2c3d4e5f60718',note:'메모',expectedNoteAt:'어제'},{id:'a1b2c3d4e5f60718',note:'메모',expectedNoteAt:1764651600000},{id:'a1b2c3d4e5f60718',note:'메모',expectedNoteAt:''}])
    assert.throws(()=>f.service.decide(f.admin,input),{status:400,code:'SYNK_RSI_HEALTH_INVALID'},JSON.stringify(input));
});

test('two tabs: a memo-only save keeps the status another tab just chose, and a status change from a stale view is refused',t=>{
  const f=fixture(t);
  push(f,board(f.iso()));
  const id='a1b2c3d4e5f60718';
  // 두 탭 모두 판단 전인 제안을 보고 있다. 탭 1이 「보류」를 고른다(판단 전이었으니 expectedDecidedAt은 null)
  const first=f.service.decide(f.admin,{id,status:'보류',expectedDecidedAt:null}).proposals[0].decision;
  assert.deepEqual(first,{status:'보류',note:'',decidedAt:f.iso(),noteUpdatedAt:f.iso()});
  // 탭 2는 아직 판단 전이라고 본 채로 「승인」을 누른다: 그사이 바뀌었으니 막는다
  assert.throws(()=>f.service.decide(f.admin,{id,status:'승인',expectedDecidedAt:null}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
  // 탭 1은 메모 칸을 연다. 그사이 탭 2가 새로 읽고 「안 함」으로 바꾼다
  f.advance(1000);
  const second=f.service.decide(f.admin,{id,status:'안 함',expectedDecidedAt:first.decidedAt}).proposals[0].decision;
  assert.equal(second.status,'안 함');
  assert.equal(second.noteUpdatedAt,first.noteUpdatedAt,'a status-only change keeps the memo time');
  // 탭 1이 메모만 저장한다: 상태는 보내지 않으므로 서버의 「안 함」이 그대로 남고 메모만 바뀐다
  f.advance(1000);
  const memo=f.service.decide(f.admin,{id,note:'  링크를 먼저 고쳐 주세요  '}).proposals[0].decision;
  assert.deepEqual(memo,{status:'안 함',note:'링크를 먼저 고쳐 주세요',decidedAt:f.iso(),noteUpdatedAt:f.iso()});
  // 탭 1이 예전 시각(first)을 들고 상태를 바꾸거나 지우려 하면 막고, 저장된 판단은 그대로다
  assert.throws(()=>f.service.decide(f.admin,{id,status:'승인',expectedDecidedAt:first.decidedAt}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
  assert.throws(()=>f.service.decide(f.admin,{id,status:'',expectedDecidedAt:first.decidedAt}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
  assert.deepEqual(f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)).status,'안 함');
  // 지금 시각을 들고 오면 바뀐다. 밀리초를 생략한 같은 시각도 같은 때로 본다
  const fresh=f.service.decide(f.admin,{id,status:'승인',expectedDecidedAt:memo.decidedAt.replace('.000Z','Z')}).proposals[0].decision;
  assert.deepEqual([fresh.status,fresh.note],['승인','']);
  // 판단이 지워진 뒤에는 메모만 저장할 수 없다
  f.advance(1000);
  f.service.decide(f.admin,{id,status:'',expectedDecidedAt:fresh.decidedAt});
  assert.throws(()=>f.service.decide(f.admin,{id,note:'늦은 메모'}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
  assert.equal(f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)),null);
  // expectedDecidedAt 없이 보내는 예전 화면은 예전처럼 바로 바뀐다
  assert.equal(f.service.decide(f.admin,{id,status:'보류'}).proposals[0].decision.status,'보류');
});

test('two tabs editing the same memo: the second save is refused with 409, and a status-only change in the other tab never blocks the memo',t=>{
  const f=fixture(t);
  push(f,board(f.iso()));
  const id='a1b2c3d4e5f60718';
  const start=f.service.decide(f.admin,{id,status:'보류',note:'처음 메모',expectedDecidedAt:null}).proposals[0].decision;
  assert.equal(start.noteUpdatedAt,start.decidedAt);
  // 두 탭이 같은 판단의 메모 칸을 열었다. 둘 다 같은 메모 시각을 보고 있다
  const seen=f.service.view(f.admin).proposals[0].decision.noteUpdatedAt;
  assert.equal(seen,start.noteUpdatedAt);
  // 탭 1이 먼저 저장한다
  f.advance(1000);
  const saved=f.service.decide(f.admin,{id,note:'탭 1 메모',expectedNoteAt:start.noteUpdatedAt}).proposals[0].decision;
  assert.deepEqual(saved,{status:'보류',note:'탭 1 메모',decidedAt:f.iso(),noteUpdatedAt:f.iso()});
  // 탭 2는 옛 메모 시각을 들고 저장한다: 탭 1의 메모를 덮지 않고 409로 거절한다
  f.advance(1000);
  assert.throws(()=>f.service.decide(f.admin,{id,note:'탭 2 메모',expectedNoteAt:seen}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED',message:'다른 화면에서 메모가 바뀌었어요. 새로 고침한 뒤 다시 저장해 주세요.'});
  assert.equal(f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)).note,'탭 1 메모');
  // 판단 전으로 본 화면(null)이 메모만 저장하려 해도 막는다
  assert.throws(()=>f.service.decide(f.admin,{id,note:'늦은 메모',expectedNoteAt:null}),{status:409,code:'SYNK_RSI_HEALTH_CHANGED'});
  // 새로 읽은 메모 시각으로는 저장된다. 밀리초를 생략한 같은 시각도 같은 때로 본다
  const fresh=f.service.view(f.admin).proposals[0].decision.noteUpdatedAt;
  const second=f.service.decide(f.admin,{id,note:'탭 2 메모',expectedNoteAt:fresh.replace('.000Z','Z')}).proposals[0].decision;
  assert.deepEqual([second.status,second.note,second.noteUpdatedAt],['보류','탭 2 메모',f.iso()]);

  // 탭 1이 메모 칸을 열어 둔 사이 탭 2가 상태만 「안 함」으로 바꾼다(메모는 그대로 보낸다)
  const opened=f.service.view(f.admin).proposals[0].decision;
  f.advance(1000);
  const statusOnly=f.service.decide(f.admin,{id,status:'안 함',note:'탭 2 메모',expectedDecidedAt:opened.decidedAt}).proposals[0].decision;
  assert.deepEqual([statusOnly.status,statusOnly.decidedAt,statusOnly.noteUpdatedAt],['안 함',f.iso(),opened.noteUpdatedAt],'a status-only change keeps the memo time');
  // 탭 1의 메모 저장은 막히지 않고, 「안 함」을 그대로 둔 채 메모만 바꾼다
  f.advance(1000);
  const memo=f.service.decide(f.admin,{id,note:'링크부터 고쳐 주세요',expectedNoteAt:opened.noteUpdatedAt}).proposals[0].decision;
  assert.deepEqual(memo,{status:'안 함',note:'링크부터 고쳐 주세요',decidedAt:f.iso(),noteUpdatedAt:f.iso()});
  assert.deepEqual([f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)).status,f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)).noteUpdatedAt],['안 함',f.iso()]);
  // 판단이 지워진 뒤의 메모 저장은 판단이 지워졌다고 답한다
  f.service.decide(f.admin,{id,status:'',expectedDecidedAt:memo.decidedAt});
  assert.throws(()=>f.service.decide(f.admin,{id,note:'늦은 메모',expectedNoteAt:memo.noteUpdatedAt}),{status:409,message:/판단이 지워졌어요/});
  // 이 칸이 생기기 전의 문서는 판단한 때를 메모 시각으로 본다
  f.advance(1000);
  f.store.put(RSI_KINDS.decision,rsiDecisionKey(id),{id,status:'승인',note:'옛 메모',decidedAt:'2026-12-02T04:00:00.000Z',decidedBy:f.admin.id});
  assert.equal(f.service.view(f.admin).proposals[0].decision.noteUpdatedAt,'2026-12-02T04:00:00.000Z');
  assert.equal(f.service.decide(f.admin,{id,note:'새 메모',expectedNoteAt:'2026-12-02T04:00:00.000Z'}).proposals[0].decision.note,'새 메모');
});

test('Korean user-name emails and Bearer tokens are refused in the board and in a memo, and package@version still passes',t=>{
  const bearer='Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJl';
  // 앞 8자 안에 !#$%@ 같은 글자가 섞인 토큰도 Bearer 토큰이다(PC 도구의 가리기와 같은 꼴, 카본 G2)
  const odd=['Bearer abcdefgh!rest_of_32char_token','Bearer ab#$%@cdefgh12','Bearer !#$%@&*abcdefghij'];
  for(const value of ['홍길동@example.com','연락: 홍길동@example.com 으로',bearer,`Authorization: ${bearer}`,'bearer abcdefgh12345678','김유호123@mail.example.co.kr',...odd])
    assert.equal(RSI_SECRET.test(value),true,value);
  for(const value of ['node@22.11.0 으로 올림','eslint@9.15.0','@playwright/test@1.49.0','Bearer 짧음','Bearer 토큰은 가렸어요','Bearer [가림] 로 호출'])
    assert.equal(RSI_SECRET.test(value),false,value);
  const bad=(over,label)=>assert.throws(()=>rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z',over)),{status:400,code:'SYNK_RSI_HEALTH_INVALID'},label);
  for(const secret of ['홍길동@example.com',bearer,...odd]){
    bad({pauseReason:`알림: ${secret}`},'pause reason '+secret);
    bad({proposals:[proposal({evidence:`${secret} 확인`})]},'evidence '+secret);
    bad({lessons:[{date:'2026-12-01',files:[],reason:secret,commit:''}]},'lesson '+secret);
  }
  assert.equal(rsiHealthSnapshotInput(board('2026-12-02T05:00:00.000Z',{lessons:[{date:'2026-12-01',files:[],reason:'node@22.11.0 으로 올림',commit:''}]})).body.lessons[0].reason,'node@22.11.0 으로 올림');
  const f=fixture(t);
  push(f,board(f.iso()));
  const id='a1b2c3d4e5f60718';
  for(const secret of ['홍길동@example.com 에게 물어봐요',`${bearer} 로 확인`]){
    assert.throws(()=>f.service.decide(f.admin,{id,status:'보류',note:secret}),{status:400,code:'SYNK_RSI_HEALTH_INVALID'},secret);
  }
  assert.equal(f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)),null,'a refused memo stores nothing');
  f.service.decide(f.admin,{id,status:'보류',note:'node@22.11.0 으로 올리고 봐요'});
  assert.throws(()=>f.service.decide(f.admin,{id,note:'홍길동@example.com'}),{status:400,code:'SYNK_RSI_HEALTH_INVALID'});
  assert.throws(()=>f.service.decide(f.admin,{id,note:bearer}),{status:400,code:'SYNK_RSI_HEALTH_INVALID'});
  assert.equal(f.store.get(RSI_KINDS.decision,rsiDecisionKey(id)).note,'node@22.11.0 으로 올리고 봐요');
});

test('the upload token: issued once in plain text, stored only as a hash, rotated and revoked at once, and dead with its admin or its year',t=>{
  const f=fixture(t);
  const rows=()=>f.store.db.prepare('SELECT * FROM tokens WHERE purpose=?').all(RSI_UPLOAD_TOKEN_PURPOSE);
  const refused=(token,label)=>assert.throws(()=>f.service.authenticateUploadToken(token),{status:401,code:'SYNK_RSI_HEALTH_UPLOAD_TOKEN'},label);
  const first=f.service.issueUploadToken(f.admin);
  assert.match(first.token,/^[A-Za-z0-9_-]{43}$/,'32 random bytes in base64url');
  assert.equal(first.issuedAt,f.iso());
  assert.equal(Date.parse(first.expiresAt)-Date.parse(first.issuedAt),RSI_UPLOAD_TOKEN_MINUTES*60000);
  assert.equal(RSI_UPLOAD_TOKEN_MINUTES,365*24*60,'one year');
  assert.deepEqual(first.view.uploadToken,{configured:true,issuedAt:first.issuedAt,expiresAt:first.expiresAt});
  // 저장소에는 해시와 발급 기록만 있다. 평문은 어디에도 없다
  const [row]=rows();
  assert.equal(rows().length,1);
  assert.deepEqual([row.hash,row.userId,row.expiresAt],[sha256(first.token),f.admin.id,first.expiresAt]);
  assert.deepEqual(JSON.parse(row.body),{issuedAt:first.issuedAt,issuedBy:f.admin.id,scope:'rsi-health:snapshot'});
  assert.equal(JSON.stringify(f.store.db.prepare('SELECT * FROM tokens').all()).includes(first.token),false);
  assert.equal(f.store.readToken(first.token,'session'),null,'the upload token is never a login session');
  // 화면 답에는 평문도 해시도 없다
  push(f,board(f.iso()));
  for(const seen of [JSON.stringify(f.service.view(f.admin)),JSON.stringify(f.service.decide(f.admin,{id:'a1b2c3d4e5f60718',status:'보류'}))]){
    assert.equal(seen.includes(first.token),false);assert.equal(seen.includes(row.hash),false);
  }
  // 확인: 꼴이 맞고 저장된 토큰이면 발급한 관리자를 돌려준다
  const auth=f.service.authenticateUploadToken(first.token);
  assert.deepEqual([auth.user.id,auth.hash,auth.expiresAt],[f.admin.id,row.hash,first.expiresAt]);
  f.advance(1000);
  assert.equal(f.service.snapshot(auth.user,board(f.iso())).stored,true);
  assert.equal(f.store.get(RSI_KINDS.snapshot,'snapshot').receivedBy,f.admin.id);
  for(const bad of [undefined,null,42,{},'',' '+first.token,first.token+'\n',`${first.token.slice(0,20)} ${first.token.slice(21)}`,first.token.slice(0,-1)+'\u0000','x'.repeat(31),'x'.repeat(201),first.token.slice(0,-1)+(first.token.endsWith('A')?'B':'A'),'한'.repeat(40),row.hash])
    refused(bad,JSON.stringify(bad));
  // 다른 관리자가 새로 발급하면 앞 토큰은 바로 못 쓰고, 활성 토큰은 하나다
  f.advance(1000);
  const second=f.service.issueUploadToken(f.robot);
  assert.notEqual(second.token,first.token);
  refused(first.token,'rotated');
  assert.equal(f.service.authenticateUploadToken(second.token).user.id,f.robot.id);
  assert.deepEqual(rows().map(r=>r.userId),[f.robot.id]);
  assert.equal(f.service.view(f.admin).uploadToken.issuedAt,f.iso());
  // 폐기하면 바로 못 쓰고 화면은 발급 전으로 본다
  const revoked=f.service.revokeUploadToken(f.admin);
  assert.equal(revoked.revoked,true);
  assert.deepEqual(revoked.view.uploadToken,NO_TOKEN);
  refused(second.token,'revoked');
  assert.equal(rows().length,0);
  // 발급한 관리자를 끄거나 관리자가 아니게 바꾸면 바로 못 쓴다(서버의 계정 관리가 토큰을 지우지 않았어도)
  for(const change of [{role:'member'},{role:'manager'},{active:false}]){
    const issued=f.service.issueUploadToken(f.robot);
    const before=f.store.get('users',f.robot.id);
    f.store.put('users',f.robot.id,{...before,...change});
    refused(issued.token,JSON.stringify(change));
    assert.deepEqual(f.service.view(f.admin).uploadToken,NO_TOKEN,'the screen does not call a dead token configured');
    f.store.put('users',f.robot.id,before);
    f.service.revokeUploadToken(f.admin);
  }
  f.store.remove('users',f.robot.id);
  // 발급한 관리자가 지워져도 못 쓴다
  const orphan=f.service.issueUploadToken(f.admin);
  f.store.db.prepare('UPDATE tokens SET userId=? WHERE purpose=?').run(f.robot.id,RSI_UPLOAD_TOKEN_PURPOSE);
  refused(orphan.token,'owner removed');
  // 1년이 지나면 못 쓴다
  const yearly=f.service.issueUploadToken(f.admin);
  f.advance(RSI_UPLOAD_TOKEN_MINUTES*60000-1000);
  assert.equal(f.service.authenticateUploadToken(yearly.token).user.id,f.admin.id);
  f.advance(2000);
  refused(yearly.token,'expired');
  assert.deepEqual(f.service.view(f.admin).uploadToken,NO_TOKEN);
});

function routeHarness(t){
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}],['robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}}]]);
  let duringBody=null,stopped=false;
  const session=req=>sessions.get(req.who)||null;
  const body=async (req,limits)=>{req.limits=limits;if(duringBody){const run=duringBody;duringBody=null;run(req);}return req.payload;};
  const sent=[];const send=(res,status,payload)=>{sent.push({status,payload});};
  const routes=createRsiHealthRoutes({service:f.service,body,send,session,origin:ORIGIN,isStopped:()=>stopped});
  // 사람의 화면 요청: 세션(who)에 같은 출처, CSRF, 브라우저 머리말이 붙는다. undefined로 준 머리말은 빼고 보낸다.
  const call=async({who='admin',method='GET',path='/api/rsi-health',search='',headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,'sec-fetch-site':'same-origin',...headers},payload};
    for(const [key,value] of Object.entries(req.headers))if(value===undefined)delete req.headers[key];
    const before=sent.length;
    try{const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:headers['x-synk-demo']==='1'});return {handled,...(sent.length>before?sent.at(-1):{}),cache:res.headers['Cache-Control'],limits:req.limits};}
    catch(error){return {error,cache:res.headers['Cache-Control'],limits:req.limits};}
  };
  // PC 도구의 요청: 세션 없이 Bearer 토큰만 싣는다(Node fetch는 Origin과 Sec-Fetch-Site를 붙이지 않는다).
  const pc=({token,method='POST',path='/api/rsi-health/snapshot',search='',headers={},payload}={})=>
    call({who:'nobody',method,path,search,payload,headers:{origin:undefined,'x-csrf-token':undefined,'sec-fetch-site':undefined,...(token!==undefined?{authorization:`Bearer ${token}`}:{}),...headers}});
  return {f,call,pc,sessions,during:run=>{duringBody=run;},stop:()=>{stopped=true;}};
}

test('session routes ask for an admin session and refuse demo, queries, unknown paths, wrong methods and GET bodies',async t=>{
  const {call,pc,stop}=routeHarness(t);
  assert.equal((await call({path:'/api/rsi-health-extra'})).handled,false);
  assert.equal((await call({path:'/api/collected'})).handled,false);
  assert.equal((await call({who:'nobody'})).error.status,401);
  assert.equal((await call({who:'member'})).error.status,403);
  assert.equal((await call({who:'member',method:'POST',path:'/api/rsi-health/upload-token',payload:{}})).error.code,'SYNK_RSI_HEALTH_ADMIN');
  assert.equal((await call({headers:{'x-synk-demo':'1'}})).error.code,'SYNK_RSI_HEALTH_DEMO');
  assert.equal((await call({search:'?x=1'})).error.status,400);
  assert.equal((await call({method:'POST'})).error.status,405);
  assert.equal((await call({path:'/api/rsi-health/decision'})).error.status,405);
  for(const method of ['GET','PUT','PATCH'])assert.equal((await call({method,path:'/api/rsi-health/upload-token'})).error.status,405,method);
  assert.equal((await call({path:'/api/rsi-health/delete',method:'POST'})).error.status,404);
  assert.equal((await call({path:'/api/rsi-health/snapshot/x',method:'POST'})).error.status,404);
  assert.equal((await call({headers:{'content-length':'5'}})).error.status,400);
  assert.equal((await call({headers:{'transfer-encoding':'chunked'}})).error.status,400);
  // 판 올리기 길은 토큰 길이다. 세션만 있는 요청은 Bearer가 없어 401이다
  const sessionPush=await call({method:'POST',path:'/api/rsi-health/snapshot',payload:board('2026-12-02T05:00:00.000Z')});
  assert.deepEqual([sessionPush.error.status,sessionPush.error.code,sessionPush.limits],[401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN',undefined]);
  const ok=await call();
  assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.equal(ok.payload.ready,false);assert.deepEqual(ok.payload.uploadToken,NO_TOKEN);
  stop();
  for(const stopping of [await call(),await pc({token:'x'.repeat(43),payload:{}})]){assert.equal(stopping.error.status,503);assert.equal(stopping.cache,'no-store');}
});

test('decisions and token management need the same origin, the session CSRF token and the browser header, bodies are capped and a session lost while reading is refused',async t=>{
  const {f,call,sessions,during}=routeHarness(t);
  push(f,board(f.iso()));
  const writes=[['/api/rsi-health/decision','POST',{id:'a1b2c3d4e5f60718',status:'안 함'}],['/api/rsi-health/upload-token','POST',{}],['/api/rsi-health/upload-token','DELETE',undefined]];
  for(const [path,method,payload] of writes){
    const label=`${method} ${path}`;
    for(const headers of [{origin:'https://evil.example'},{origin:undefined},{'x-csrf-token':'wrong'},{'x-csrf-token':undefined}]){
      const refused=await call({method,path,headers,payload});
      assert.equal(refused.error.code,'SYNK_RSI_HEALTH_CSRF',label+JSON.stringify(headers));assert.equal(refused.limits,undefined);
    }
    // 브라우저가 붙이는 Sec-Fetch-Site: same-origin이 없으면 본문을 읽기 전에 거절한다
    for(const site of [undefined,'none','cross-site','same-site']){
      const refused=await call({method,path,headers:{'sec-fetch-site':site},payload});
      assert.equal(refused.error.code,'SYNK_RSI_HEALTH_BROWSER',label+String(site));assert.equal(refused.limits,undefined);
    }
  }
  assert.equal(f.store.all(RSI_KINDS.decision).length,0);
  assert.deepEqual(f.service.view(f.admin).uploadToken,NO_TOKEN);
  const decided=await call({method:'POST',path:'/api/rsi-health/decision',payload:{id:'a1b2c3d4e5f60718',status:'승인',note:'좋아요'}});
  assert.equal(decided.payload.proposals[0].decision.status,'승인');assert.equal(decided.limits.maxBytes,RSI_LIMITS.decisionBytes);
  // 토큰 발급 본문은 빈 객체 하나(256바이트까지)다
  for(const payload of [{x:1},[],null,'x',1])assert.equal((await call({method:'POST',path:'/api/rsi-health/upload-token',payload})).error.code,'SYNK_RSI_HEALTH_INVALID',JSON.stringify(payload));
  assert.deepEqual(f.service.view(f.admin).uploadToken,NO_TOKEN);
  const issued=await call({method:'POST',path:'/api/rsi-health/upload-token',payload:{}});
  assert.equal(issued.status,200);assert.equal(issued.limits.maxBytes,256);
  assert.match(issued.payload.token,/^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(issued.payload.view.uploadToken,{configured:true,issuedAt:issued.payload.issuedAt,expiresAt:issued.payload.expiresAt});
  const viewed=await call();
  assert.equal(JSON.stringify(viewed.payload).includes(issued.payload.token),false,'GET never carries the token');
  assert.equal(JSON.stringify(viewed.payload).includes(sha256(issued.payload.token)),false,'GET never carries the hash');
  // 폐기는 본문이 없다
  assert.equal((await call({method:'DELETE',path:'/api/rsi-health/upload-token',headers:{'content-length':'2'}})).error.code,'SYNK_RSI_HEALTH_INVALID');
  assert.equal((await call({method:'DELETE',path:'/api/rsi-health/upload-token',headers:{'transfer-encoding':'chunked'}})).error.code,'SYNK_RSI_HEALTH_INVALID');
  assert.equal(f.service.authenticateUploadToken(issued.payload.token).user.id,f.admin.id,'a refused revoke keeps the token');
  const revoked=await call({method:'DELETE',path:'/api/rsi-health/upload-token',headers:{'content-length':'0'}});
  assert.deepEqual([revoked.status,revoked.payload.revoked,revoked.payload.view.uploadToken,revoked.limits],[200,true,NO_TOKEN,undefined]);
  assert.throws(()=>f.service.authenticateUploadToken(issued.payload.token),{status:401});
  // 본문을 읽는 사이 로그아웃했거나 CSRF가 바뀌면 거절하고 아무것도 바꾸지 않는다
  during(()=>sessions.delete('admin'));
  assert.equal((await call({method:'POST',path:'/api/rsi-health/decision',payload:{id:'a1b2c3d4e5f60718',status:''}})).error.status,401);
  assert.equal(f.store.all(RSI_KINDS.decision).length,1,'the decision survives the refused clear');
  during(()=>sessions.set('robot',{...sessions.get('robot'),body:{csrfToken:'rotated'}}));
  assert.equal((await call({who:'robot',method:'POST',path:'/api/rsi-health/upload-token',payload:{}})).error.code,'SYNK_RSI_HEALTH_CSRF');
  assert.deepEqual(f.service.view(f.robot).uploadToken,NO_TOKEN,'no token was issued');
  sessions.set('robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}});
  during(()=>sessions.set('robot',{hash:'h-other',user:f.robot,body:{csrfToken:'csrf-robot'}}));
  assert.equal((await call({who:'robot',method:'POST',path:'/api/rsi-health/upload-token',payload:{}})).error.status,401);
  assert.deepEqual(f.service.view(f.robot).uploadToken,NO_TOKEN);
  const bare=routeHarness(t);
  const noToken=createRsiHealthRoutes({service:bare.f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:bare.f.admin,body:{}}),origin:ORIGIN});
  for(const path of ['/api/rsi-health/decision','/api/rsi-health/upload-token'])
    await assert.rejects(noToken({method:'POST',headers:{origin:ORIGIN,'sec-fetch-site':'same-origin'},payload:{}},{setHeader(){}},{url:new URL(path,ORIGIN)}),{code:'SYNK_RSI_HEALTH_CSRF'});
  const noOrigin=createRsiHealthRoutes({service:bare.f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:bare.f.admin,body:{csrfToken:'c'}}),origin:undefined});
  await assert.rejects(noOrigin({method:'POST',headers:{'x-csrf-token':'c','sec-fetch-site':'same-origin'},payload:{}},{setHeader(){}},{url:new URL('/api/rsi-health/upload-token',ORIGIN)}),{code:'SYNK_RSI_HEALTH_CSRF'});
});

test('the snapshot path takes only the upload token: a session cookie is refused even next to the token, and the token is checked before and after the body',async t=>{
  const {f,pc,during}=routeHarness(t);
  const {token}=f.service.issueUploadToken(f.admin);
  const payload=board(f.iso());
  const missing=await pc({payload});
  assert.deepEqual([missing.error.status,missing.error.code,missing.limits],[401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN',undefined]);
  for(const authorization of ['Basic '+token,'Bearer','Bearer ','Bearer  '+token,`Bearer ${token} x`,'Bearer'+token,token,'Token '+token]){
    const refused=await pc({payload,headers:{authorization}});
    assert.deepEqual([refused.error.status,refused.error.code,refused.limits],[401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN',undefined],authorization.replace(token,'<token>'));
  }
  for(const wrong of ['x'.repeat(43),sha256(token),token.slice(0,31)]){
    const refused=await pc({token:wrong,payload});
    assert.deepEqual([refused.error.status,refused.limits],[401,undefined]);
  }
  // 회사 세션 쿠키가 실려 오면 토큰이 맞아도 본문을 읽기 전에 거절한다(브라우저 화면으로는 판을 올리지 못한다)
  for(const cookie of ['synk_company_session=abc','theme=dark; synk_company_session=abc','synk_company_session=']){
    const refused=await pc({token,payload,headers:{cookie,origin:ORIGIN,'sec-fetch-site':'same-origin','x-csrf-token':'csrf-admin'}});
    assert.deepEqual([refused.error.status,refused.error.code,refused.limits],[403,'SYNK_RSI_HEALTH_TOKEN_ONLY',undefined],cookie);
  }
  assert.equal(f.store.get(RSI_KINDS.snapshot,'snapshot'),null);
  assert.equal((await pc({token,payload,headers:{'x-synk-demo':'1'}})).error.code,'SYNK_RSI_HEALTH_DEMO');
  assert.equal((await pc({token,payload,search:'?x=1'})).error.status,400);
  for(const method of ['GET','PUT','DELETE'])assert.equal((await pc({token,method})).error.status,405,method);
  // 맞는 토큰: 다른 쿠키(화면 설정 같은)는 괜찮다. 서버 판의 받은 이는 토큰을 발급한 관리자다
  const ok=await pc({token,payload,headers:{cookie:'theme=dark'}});
  assert.deepEqual([ok.status,ok.payload.stored,ok.limits.maxBytes,ok.cache],[200,true,RSI_LIMITS.bytes,'no-store']);
  assert.equal(f.store.get(RSI_KINDS.snapshot,'snapshot').receivedBy,f.admin.id);
  assert.equal((await pc({token:token,payload:board(new Date(Date.parse(f.iso())+1000).toISOString()),headers:{authorization:`bearer ${token}`}})).status,200,'the scheme name is case-insensitive');
  // 본문을 읽는 사이 폐기 · 교체 · 발급 관리자 끄기가 일어나면 읽은 뒤 거절하고 아무것도 저장하지 않는다
  const stored=()=>f.store.get(RSI_KINDS.snapshot,'snapshot').status;
  let current=token;
  for(const [label,change] of [['revoked',()=>f.service.revokeUploadToken(f.admin)],['rotated',()=>f.service.issueUploadToken(f.robot)],['owner off',()=>f.store.put('users',f.admin.id,{...f.store.get('users',f.admin.id),active:false})]]){
    f.advance(5000);
    during(change);
    const late=await pc({token:current,payload:board(f.iso(),{status:'주의'})});
    assert.deepEqual([late.error?.status,late.error?.code,late.limits?.maxBytes],[401,'SYNK_RSI_HEALTH_UPLOAD_TOKEN',RSI_LIMITS.bytes],label);
    assert.equal(stored(),'정상',label);
    if(label!=='owner off'){current=f.service.issueUploadToken(f.admin).token;}
  }
});

test('the upload token never opens a session path, even with the browser header, a CSRF token or a live admin session beside it',async t=>{
  const {f,call,pc}=routeHarness(t);
  push(f,board(f.iso()));
  const {token}=f.service.issueUploadToken(f.admin);
  const dressed={origin:ORIGIN,'sec-fetch-site':'same-origin','x-csrf-token':'csrf-admin','content-type':'application/json'};
  for(const [method,path,payload] of [['GET','/api/rsi-health'],['POST','/api/rsi-health/decision',{id:'a1b2c3d4e5f60718',status:'안 함'}],['POST','/api/rsi-health/upload-token',{}],['DELETE','/api/rsi-health/upload-token']]){
    const label=`${method} ${path}`;
    for(const attempt of [await pc({token,method,path,payload}),await pc({token,method,path,payload,headers:dressed}),
      await call({method,path,payload,headers:{authorization:`Bearer ${token}`}}),await call({method,path,payload,headers:{authorization:''}})]){
      assert.deepEqual([attempt.error?.status,attempt.error?.code,attempt.limits],[403,'SYNK_RSI_HEALTH_SESSION_ONLY',undefined],label);
    }
  }
  // 아무것도 바뀌지 않았다: 판단 없음, 토큰은 그대로 하나
  assert.equal(f.store.all(RSI_KINDS.decision).length,0);
  assert.equal(f.service.authenticateUploadToken(token).user.id,f.admin.id);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM tokens WHERE purpose=?').get(RSI_UPLOAD_TOKEN_PURPOSE).n,1);
  // 같은 관리자의 세션은 그대로 보고 고른다
  assert.equal((await call()).payload.canDecide,true);
  assert.equal((await call({method:'POST',path:'/api/rsi-health/decision',payload:{id:'a1b2c3d4e5f60718',status:'승인'}})).payload.proposals[0].decision.status,'승인');
});

test('the real company server: a person reads, issues the upload token and decides, and the upload token only uploads',{timeout:65000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm,readFile}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net'),{createHash}=await import('node:crypto');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-rsi-health-server-')),probe=createServer();
    await new Promise(done=>probe.listen(0,'127.0.0.1',done));const port=probe.address().port;await new Promise(done=>probe.close(done));
    let app;
    try{
      app=createCompanyApp({dataDir:directory,port,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
      const password='synthetic-rsi-health-password';
      const user=app.store.createUser({name:'Synthetic operator',email:'rsi@example.test',role:'admin',password});
      const other=app.store.createUser({name:'Synthetic second',email:'rsi-second@example.test',role:'admin',password});
      await app.start();const base='http://127.0.0.1:'+port;
      const login=async(who)=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json','Sec-Fetch-Site':'same-origin'},body:JSON.stringify({email:who.email,password})});
        assert.equal(r.status,200);const details=await r.json();assert.equal('client' in details,false);return {details,cookie:r.headers.get('set-cookie').split(';')[0]};};
      // 사람의 화면 요청: 쿠키, 같은 출처, CSRF, 브라우저가 붙이는 머리말
      const call=async(person,path,method='GET',body,extra={})=>{
        const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:person.cookie,'x-csrf-token':person.details.csrfToken,'Sec-Fetch-Site':'same-origin',...(body!==undefined?{'content-type':'application/json'}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});
        return {status:r.status,body:await r.json().catch(()=>null)};
      };
      // PC 도구의 요청: 쿠키 없이 Bearer만 싣는다
      const bearer=async(token,path,method='POST',body,extra={})=>{
        const r=await fetch(base+path,{method,redirect:'error',headers:{authorization:`Bearer ${token}`,...(body!==undefined?{'content-type':'application/json'}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});
        return {status:r.status,body:await r.json().catch(()=>null)};
      };
      const upload=(token,board,extra)=>bearer(token,'/api/rsi-health/snapshot','POST',board,extra);
      for(const [path,type] of [['/rsi-health.js','javascript'],['/rsi-health.css','css']]){
        const r=await fetch(base+path);assert.equal(r.status,200,path);assert.match(r.headers.get('content-type'),new RegExp(type));await r.arrayBuffer();
      }
      const person=await login(user);
      const first=await call(person,'/api/rsi-health');
      assert.deepEqual([first.status,first.body.ready,first.body.canDecide,first.body.uploadToken],[200,false,false,{configured:false,issuedAt:null,expiresAt:null}]);
      // 로그인은 세션 종류를 적지 않는다(머리말로 권한을 가르지 않는다)
      assert.equal(app.store.db.prepare("SELECT body FROM tokens WHERE purpose='session'").all().some(row=>'client' in JSON.parse(row.body)),false);
      const item={id:'a1b2c3d4e5f60718',area:'지침',title:'핵심 문서 나누기',gain:'',evidence:'',question:'',source:'계기판',seenAt:'2026-12-02'};
      let tick=0;const board=()=>({version:1,generatedAt:new Date(Date.now()+(++tick)*10).toISOString(),status:'정상',pauseReason:'',latestDate:'2026-12-02',
        metrics:{finish:{bloatedDocs:1,staleSpots:3},quality:{firstPassRate:null,slipAfterBlock:null},picks:{hitRate:null,collectIssues:0},speed:{gateMisses:0,reviewChains:0}},
        trend:[],candidates:[],proposals:[item],runs:[],lessons:[]});
      // 사람의 세션으로는 판을 올리지 못한다(쿠키만, 화면 머리말까지 다 붙여도)
      const cookiePush=await fetch(base+'/api/rsi-health/snapshot',{method:'POST',headers:{Origin:base,Cookie:person.cookie,'x-csrf-token':person.details.csrfToken,'Sec-Fetch-Site':'same-origin','content-type':'application/json'},body:JSON.stringify(board())});
      assert.equal(cookiePush.status,403);assert.equal((await cookiePush.json()).code,'SYNK_RSI_HEALTH_TOKEN_ONLY');
      const anonymous=await fetch(base+'/api/rsi-health/snapshot',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(board())});
      assert.equal(anonymous.status,401);assert.equal((await anonymous.json()).code,'SYNK_RSI_HEALTH_UPLOAD_TOKEN');
      // 토큰 발급은 화면 머리말과 CSRF가 있어야 하고, 본문은 빈 객체 하나다
      assert.equal((await call(person,'/api/rsi-health/upload-token','POST',{},{'Sec-Fetch-Site':'cross-site'})).body.code,'SYNK_RSI_HEALTH_BROWSER');
      assert.equal((await call(person,'/api/rsi-health/upload-token','POST',{},{'x-csrf-token':'wrong'})).body.code,'SYNK_RSI_HEALTH_CSRF');
      assert.equal((await call(person,'/api/rsi-health/upload-token','POST',{x:1})).status,400);
      assert.equal((await call(person,'/api/rsi-health/upload-token','POST',{pad:'x'.repeat(300)})).status,413);
      const issued=await call(person,'/api/rsi-health/upload-token','POST',{});
      assert.equal(issued.status,200);
      const token=issued.body.token;
      assert.match(token,/^[A-Za-z0-9_-]{43}$/);
      assert.equal(Date.parse(issued.body.expiresAt)-Date.parse(issued.body.issuedAt),365*86400000);
      assert.deepEqual(issued.body.view.uploadToken,{configured:true,issuedAt:issued.body.issuedAt,expiresAt:issued.body.expiresAt});
      // 서버에는 해시만 있다. 데이터베이스 파일 어디에도 평문이 없다
      const hash=createHash('sha256').update(token).digest('hex');
      const rows=app.store.db.prepare("SELECT hash,userId,body FROM tokens WHERE purpose='rsi-health-upload'").all();
      assert.deepEqual(rows.map(row=>[row.hash,row.userId]),[[hash,user.id]]);
      assert.equal(rows[0].body.includes(token),false);
      for(const file of ['company.sqlite','company.sqlite-wal']){const bytes=await readFile(join(directory,file)).catch(()=>Buffer.alloc(0));assert.equal(bytes.includes(Buffer.from(token)),false,file);}
      const viewed=JSON.stringify((await call(person,'/api/rsi-health')).body);
      assert.equal(viewed.includes(token)||viewed.includes(hash),false);
      // PC 도구는 토큰으로 판을 올리고 판단을 받아 간다
      const pushed=await upload(token,board());
      assert.equal(pushed.status,200);assert.equal(pushed.body.stored,true);assert.deepEqual(pushed.body.decisions,[]);
      const both=await upload(token,board(),{Cookie:person.cookie});
      assert.equal(both.status,403);assert.equal(both.body.code,'SYNK_RSI_HEALTH_TOKEN_ONLY');
      // 같은 토큰으로는 보기 · 판단 · 토큰 관리를 하지 못한다(화면 머리말과 CSRF를 붙여도, 사람의 쿠키를 곁들여도)
      const dressed={Origin:base,'x-csrf-token':person.details.csrfToken,'Sec-Fetch-Site':'same-origin'};
      for(const [path,method,body] of [['/api/rsi-health','GET'],['/api/rsi-health/decision','POST',{id:item.id,status:'안 함'}],['/api/rsi-health/upload-token','POST',{}],['/api/rsi-health/upload-token','DELETE']]){
        for(const attempt of [await bearer(token,path,method,body),await bearer(token,path,method,body,dressed),await call(person,path,method,body,{authorization:`Bearer ${token}`})]){
          assert.equal(attempt.status,403,`${method} ${path}`);assert.equal(attempt.body.code,'SYNK_RSI_HEALTH_SESSION_ONLY',`${method} ${path}`);
        }
      }
      assert.equal((await call(person,'/api/rsi-health')).body.decisions[item.id],undefined,'the token wrote no decision');
      assert.equal((await upload(token,board())).status,200,'the token was neither rotated nor revoked by those attempts');
      // 사람은 고른다. 다음 올리기에 그 판단이 PC로 간다
      const decided=await call(person,'/api/rsi-health/decision','POST',{id:item.id,status:'승인'});
      assert.equal(decided.status,200);assert.equal(decided.body.proposals[0].decision.status,'승인');assert.equal(decided.body.undecided,0);assert.equal(decided.body.canDecide,true);
      assert.equal((await call(person,'/api/rsi-health/decision','POST',{id:item.id,status:'승인'},{'Sec-Fetch-Site':'none'})).body.code,'SYNK_RSI_HEALTH_BROWSER');
      assert.equal((await call(person,'/api/rsi-health?x=1')).status,400);
      assert.equal((await call(person,'/api/rsi-health/decision','POST',{id:item.id,status:'보류',pad:'x'.repeat(3000)})).status,413);
      const again=await upload(token,board());
      assert.equal(again.status,200);assert.deepEqual(again.body.decisions.map(d=>[d.id,d.status]),[[item.id,'승인']]);
      // 새 토큰으로 바꾸면 앞 토큰은 바로 401이다
      const rotated=(await call(person,'/api/rsi-health/upload-token','POST',{})).body.token;
      assert.notEqual(rotated,token);
      const old=await upload(token,board());
      assert.equal(old.status,401);assert.equal(old.body.code,'SYNK_RSI_HEALTH_UPLOAD_TOKEN');
      assert.equal((await upload(rotated,board())).status,200);
      // 폐기하면 바로 401이고 화면은 발급 전으로 본다
      const revoked=await call(person,'/api/rsi-health/upload-token','DELETE');
      assert.equal(revoked.status,200);assert.equal(revoked.body.revoked,true);assert.equal(revoked.body.view.uploadToken.configured,false);
      assert.equal((await upload(rotated,board())).status,401);
      // 발급한 관리자를 관리자가 아니게 바꾸거나 끄면 그 토큰은 바로 401이다
      const second=await login(other);
      const otherToken=(await call(second,'/api/rsi-health/upload-token','POST',{})).body.token;
      assert.equal((await upload(otherToken,board())).status,200);
      app.store.put('users',other.id,{...app.store.get('users',other.id),role:'member'});
      assert.equal((await upload(otherToken,board())).status,401);
      assert.equal((await call(person,'/api/rsi-health')).body.uploadToken.configured,false);
      const lastToken=(await call(person,'/api/rsi-health/upload-token','POST',{})).body.token;
      assert.equal((await upload(lastToken,board())).status,200);
      app.store.put('users',user.id,{...app.store.get('users',user.id),active:false});
      assert.equal((await upload(lastToken,board())).status,401);
      console.log('rsi health api verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-rsi-health-server-'));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  const result=await promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024});
  assert.match(result.stdout,/rsi health api verified/);
});
