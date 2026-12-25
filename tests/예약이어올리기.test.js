'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync } = require('node:child_process');
const R = require('../tools/클로드예약/lib/이어올리기');
const publish = require('../tools/바로올리기');
function temp(t) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(),'synk-resume-'));
  t.after(() => fs.rmSync(p,{recursive:true,force:true,maxRetries:4,retryDelay:100}));
  return p;
}
test('종료 때 실패도 같은 커밋의 첫 실패다. 이전 커밋이 해결되면 경보에서 빠진다',()=>{
  const a={dir:'a',head:'abc',commits:1,ok:false,reason:'check'}, b={...a,dir:'b'};
  const state={};
  R.update(state,{after:a,left:[a]});
  R.update(state,{before:a,after:b,left:[a,b]});
  assert.deepEqual(state.blockedPushes.map(x=>[x.dir,x.fails]),[['a',2]]);
  R.update(state,{before:b,left:[{...b,commits:0,changes:1}]});
  assert.deepEqual(state.blockedPushes,[]);
  assert.equal(state.lastPendingPush,undefined);
  assert.equal(state.remainingWorktrees[0].changes,1);
});
function fixture(t) {
  const dir = temp(t), bare = path.join(dir,'remote.git'), main = path.join(dir,'main');
  const run = (cwd,...args) => execFileSync('git',args,{cwd,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  run(dir,'init','--bare','-b','master',bare);
  run(dir,'init','-b','master',main);
  const m = (...args) => run(main,...args);
  m('config','user.name','tester'); m('config','user.email','test@example.invalid');
  m('config','commit.gpgSign','false'); m('config','core.autocrlf','false');
  m('remote','add','origin',bare);
  fs.mkdirSync(path.join(main, 'tools'));
  fs.copyFileSync(path.join(__dirname,'../tools/git-storage-policy.json'),path.join(main,'tools/git-storage-policy.json'));
  fs.writeFileSync(path.join(main,'a.txt'),'base\n');
  m('add','.'); m('commit','-m','base'); m('push','origin','master');
  const wt = path.join(dir,'wsched-lab-20261215-1200-198');
  m('worktree','add','-b','wsched/lab-1215-1200-198',wt,'origin/master');
  return { wt,m,w:(...a)=>run(wt,...a),main,dir,
    push:()=>publish.올리기({저장소:wt,이어올리기:true,실행:true,공용안따라감:true,운영안따라감:true}) };
}
test('목록을 잃어도 정확한 예약의 직속 사본만 고른다. 오래된 커밋은 알림만 남긴다', t=>{
  const root=temp(t), now=Date.now();
  for (const suffix of ['warm','versions-warm','20261215-1200-123','20261215-1100-456','versions-20261215-1200-123','bad']) {
    const p=path.join(root,'wsched-lab-'+suffix);fs.mkdirSync(p);fs.writeFileSync(path.join(p,'.git'),'');
  }
  const items = R.previousNames(root,'lab');
  assert.equal(items.length,3);
  const calls=[];
  const r=R.resumeTools({id:'lab',wtRoot:root,mainRepo:root,repoRoot:root,nodeBin:'node',now:()=>now,say:()=>{},
    run(cmd,args,ms,cwd){
      if(cmd!=='git'){calls.push({ms,cwd});return {status:4};}
      const p=args[1];
      const stdout=args[2]==='symbolic-ref'?items.find(x=>x.dir===p).branch:args[2]==='rev-parse'?(args[3]==='HEAD'?'a'.repeat(40):root)
        :args[2]==='log'?String(Math.floor(now/1000)-(p.endsWith('warm')?260000:p.endsWith('456')?200:10)):args[2]==='diff'?'기록.md\0':' M work\0';
      return {status:0,stdout};
    }});
  const {left,first}=r.find();
  assert.equal(left.length,3);assert.equal(left.filter(x=>x.info.stale).length,1);
  assert.match(first.wt.dir,/123$/);
  const before=r.push(first.wt,first.info,3600000);
  assert.deepEqual(calls,[{ms:R.PUSH_MS,cwd:first.wt.dir}]);
  r.push(first.wt,first.info,7200000,{afterWorker:true});
  r.push(first.wt,first.info,3600000,{afterWorker:true});
  r.push(first.wt,first.info,120000,{afterWorker:true});
  assert.deepEqual(calls.slice(1).map(x=>x.ms),[R.POST_PUSH_MS,3600000,120000]);
  const round={before,left:left.map(x=>x.info)}, s={};
  R.update(s,round);R.update(s,round);assert.equal(s.lastPendingPush.fails,2);
  assert.match(r.find(s).first.wt.dir,/456$/);
  const blocked = r.find(s).left.map(x=>({...x.info,changes:0}));
  assert.match(R.handoff({left:blocked}),/자동 재시도 중단.*123.*conflict/);
  assert.deepEqual(R.heldWork({left:blocked}).map(x=>x.dir), [first.wt.dir]);
  assert.deepEqual(R.heldWork({left:blocked,before}), []);
  const fixed = {...blocked.find(x=>x.dir===first.wt.dir), commits:0};
  R.update(s,{left:[fixed]});
  assert.equal(s.blockedPushes.length,0);
  assert.ok(R.handoff(round).includes(first.wt.dir));assert.match(R.handoff(round),/conflict/);
  assert.equal(R.outcome(124,{},{ok:true}),'timeout_pushed');
  assert.equal(R.outcome(0,null,before),'push_failed');assert.equal(R.outcome(124,null,null),'timeout');
});
test('동시 반영 뒤에는 최신 원격에서 이미 적용한 커밋을 다시 올리지 않는다',async t=>{
  const {wt,m,w,main}=fixture(t);
  fs.writeFileSync(path.join(wt,'a.txt'),'my edit\n');w('add','.');w('commit','-m','edit');
  const sha=w('rev-parse','HEAD');
  let calls=0;
  const r=await publish.올리기({저장소:wt,이어올리기:true,실행:true,공용안따라감:true,운영안따라감:true,
    시험고리:{push직전(){
      if(calls++) return;
      m('merge','--ff-only',sha);fs.writeFileSync(path.join(main,'a.txt'),'later edit\n');
      m('add','.');m('commit','-m','after edit');m('push','origin','master');
    }}});
  assert.equal(r.결과,'올릴 것 없음',JSON.stringify(r));
  assert.equal(calls,1);
  assert.equal(w('show','origin/master:a.txt'),'later edit');
});
test('두 커밋을 원격 최신 위에 올리고 메시지와 미완성 파일을 보존한다',async t=>{
  const {m,w,main,wt,push}=fixture(t);
  fs.writeFileSync(path.join(main,'other.txt'),'remote\n'); m('add','.'); m('commit','-m','other');m('push','origin','master');
  for(const title of ['first','second']){
    fs.writeFileSync(path.join(wt,title+'.txt'),title+'\n');w('add','.');w('commit','-m',title);
  }
  fs.writeFileSync(path.join(wt,'a.txt'),'working\n');
  const raw=execFileSync(process.execPath,[require.resolve('../tools/바로올리기'),'이어올리기','--실행','--json'],
    {cwd:wt,windowsHide:true,encoding:'utf8',timeout:90000});
  const r=JSON.parse(raw);assert.equal(r.결과,'올림',JSON.stringify(r));assert.equal(r.원격확인,true);
  assert.equal(w('rev-parse','HEAD'),m('rev-parse','origin/master'));
  assert.equal(w('log','-2','--format=%s'),'second\nfirst');
  assert.equal(fs.readFileSync(path.join(wt,'a.txt'),'utf8'),'working\n');
  assert.equal(w('show','HEAD:a.txt'),'base');
  assert.equal((await push()).결과,'올릴 것 없음');
  fs.writeFileSync(path.join(main,'later.txt'),'later\n');
  m('pull','--ff-only','origin','master');m('add','later.txt');m('commit','-m','later');m('push','origin','master');
  assert.equal((await push()).결과,'올릴 것 없음');
  assert.equal(w('rev-parse','HEAD'),m('rev-parse','origin/master'));
  assert.equal(fs.readFileSync(path.join(wt,'a.txt'),'utf8'),'working\n');
});
test('올리지 못한 까닭으로 깨진 시험이나 올리기의 글을 기록과 다음 지시문에 남긴다(12-25)',()=>{
  const wt={dir:'copy',branch:'wsched/lab-warm'}, said=[];
  let out;
  const r=R.resumeTools({mainRepo:'main',repoRoot:'repo',nodeBin:'node',now:Date.now,say:s=>said.push(s),run(cmd,args){
    if (cmd!=='git') return out;
    return {status:0,stdout:{'symbolic-ref':wt.branch,'rev-parse':args.at(-1)==='HEAD'?'a'.repeat(40):'common',status:'',log:'1000',diff:'기록.md\0'}[args[2]]};
  }});
  const info={...r.inspect(wt),stale:false};
  const push=(status,j)=>{ out={status,stdout:typeof j==='string'?j:JSON.stringify(j)}; return r.push(wt,info,3600000); };
  const broken=push(5,{결과:'멈춤',이유:'관련 시험이 깨졌다(2/60)',관련시험:{결과:{실패:[{파일:'tests/a.test.js'},{파일:'tests/a.test.js'},{파일:'tests/b.test.mjs'}]}}});
  assert.equal(broken.reason,'check');
  assert.equal(broken.detail,'깨진 시험 tests/a.test.js, tests/b.test.mjs');
  assert.match(said.at(-1),/1개 check · 깨진 시험 tests\/a\.test\.js, tests\/b\.test\.mjs$/);
  assert.match(R.handoff({before:broken,left:[]}),/까닭 check\(깨진 시험 tests\/a\.test\.js, tests\/b\.test\.mjs\)/);
  assert.equal(push(5,{결과:'멈춤',이유:'결정 표의 칸이\n하나 빠졌다'}).detail,'결정 표의 칸이 하나 빠졌다');
  // 글이 없거나 깨져도 예전처럼 까닭의 갈래만으로 돈다.
  assert.equal('detail' in push(124,''),false);
  assert.equal(push(0,'{').reason,'invalid');
  // 두 번 이어 막혀 멈춘 사본에도 까닭이 따라간다.
  const state={};
  R.update(state,{before:broken,left:[broken]});R.update(state,{before:broken,left:[broken]});
  assert.equal(state.blockedPushes[0].detail,broken.detail);
});
// 이 PC에서 시험하던 때는 12-21 뒤로 세 번 가운데 세 번이 검사에서 막혔다. 결과 글은 12-25에 걸린 문지기 실행의 것을 줄였다.
test('코드가 든 커밋은 문지기로 보내 GitHub가 시험하고, 글만 고쳤거나 문지기를 못 부를 때만 이 PC에서 올린다(12-25)',()=>{
  const wt={dir:'copy',branch:'wsched/lab-warm'}, calls=[];
  let files, gate, left='1000', clock=1_000_000;
  const r=R.resumeTools({mainRepo:'main',repoRoot:'repo',nodeBin:'node',now:()=>clock,run(cmd,args,ms,cwd){
    if (cmd==='git') {
      if (args[2]==='diff') return files===null?{status:128,stdout:''}:{status:0,stdout:files.join('\0')+'\0'};
      return {status:0,stdout:{'symbolic-ref':wt.branch,'rev-parse':args.at(-1)==='HEAD'?'a'.repeat(40):'common',status:'?? 임시.png\0',log:left}[args[2]]};
    }
    calls.push({tool:path.basename(args[0]),args:args.slice(1),ms,cwd});
    if (calls.at(-1).tool!=='문지기.js') return {status:0,stdout:JSON.stringify({결과:'올림',원격확인:true})};
    clock+=60_000;
    if (/^합쳐졌다/m.test(gate.stdout)) left='';
    return gate;
  }});
  const info={...r.inspect(wt),stale:false};
  const push=(list,answer,o,ms=7200000)=>{ files=list; gate=answer; left='1000'; calls.length=0; return r.push(wt,info,ms,o); };
  const 코드=['docs/기록.md','tools/a.js'];
  assert.equal(push(코드,{status:0,stdout:'합쳐졌다: master 0123456789'},{afterWorker:true}).ok,true);
  assert.deepEqual(calls,[{tool:'문지기.js',args:['올리기','--기다림','--남기고'],ms:R.POST_PUSH_MS,cwd:'copy'}]);
  const broken=push(코드,{status:1,stdout:['보냈다: 가 · 파일 2개 · 0123456789 · 통과하면 저절로 합쳐진다','  ✓ 핵심 화면 열기 24초','  ✗ 코드와 이어진 시험 1/3 854초',
    '    알림: 여기서는 master에서도 깨져 있다: tests/b.test.cjs','    ✗ 시험이 깨졌다: tests/a.test.mjs › 폭을 잡는다 — 기대: []','통과하지 못해 합치지 않았다: https://github.com/x'].join('\n')});
  assert.equal(broken.reason,'check');
  assert.equal(broken.detail,'시험이 깨졌다: tests/a.test.mjs › 폭을 잡는다 — 기대: []');
  assert.equal(calls[0].ms,R.PUSH_MS);
  assert.equal(push(코드,{status:3,stdout:'master와 겹친 곳이 있어 보내지 않았다: a.js'}).reason,'conflict');
  assert.equal(push(코드,{status:1,stdout:'보내지 않았다. 먼저 고칠 것 1개\n  ✗ 저장 용량 검사: 큰 파일'}).detail,'저장 용량 검사: 큰 파일');
  assert.equal(push(코드,{status:1,stdout:'보냈다: 가 · 파일 2개\n  실행을 못 찾아 기다리지 못했다'}).detail,'실행을 못 찾아 기다리지 못했다');
  // 기다리다 끊겨도 보낸 뒤라면 GitHub가 마저 합친다. 다음 회차가 그것을 알고 시작한다.
  const 끊김=stdout=>push(코드,{status:null,stdout,error:{code:'ETIMEDOUT'}});
  assert.match(끊김('보냈다: 가 · 파일 2개').detail,/저절로 합친다/);
  assert.equal(끊김('').reason,'timeout');assert.equal('detail' in 끊김(''),false);
  assert.ok(calls.every(c=>c.tool==='문지기.js'),'걸린 커밋을 이 PC에서 다시 올렸다');
  // 바뀐 파일을 못 읽었으면 시험이 필요한 것으로 본다.
  push(null,{status:0,stdout:'합쳐졌다: master 0123456789'});assert.deepEqual(calls.map(c=>c.tool),['문지기.js']);
  assert.equal(push(['docs/기록.md','지시문.txt'],null).ok,true);assert.deepEqual(calls.map(c=>c.tool),['바로올리기.js']);
  // 보내지도 못한 것은 막힌 것이 아니다. 그 사이 쓴 시간을 빼고 이 PC에서 올린다. 같은 내용이 먼저 올라가 있던 사본도 이쪽이 master에 맞춘다.
  for (const 못보냄 of [{status:2,stdout:'',stderr:'이 자리에서는 문지기를 부를 수 없다'},{status:1,stdout:'',stderr:'git을 못 돌렸다: ETIMEDOUT'},{status:0,stdout:'master와 내용이 같다. 올릴 것이 없다'}]) {
    assert.equal(push(코드,못보냄).ok,true);
    assert.deepEqual(calls.map(c=>[c.tool,c.ms]),[['문지기.js',R.PUSH_MS],['바로올리기.js',R.PUSH_MS-60_000]]);
  }
  assert.equal(push(코드,{status:2,stdout:''},{},60_500).reason,'budget');assert.equal(calls.length,1);
});
test('미완성 파일만 있는 사본도 새것부터 세 개만 인계한다',t=>{
  const now=Date.now(), root=temp(t);
  const dir=path.join(root,'wsched-lab-warm');
  fs.mkdirSync(dir);
  for (const name of ['.git','work']) {
    const file=path.join(dir,name);fs.writeFileSync(file,'');fs.utimesSync(file,now/1000-300000,now/1000-300000);
  }
  const r=R.resumeTools({id:'lab',wtRoot:root,mainRepo:root,now:()=>now,run(cmd,args){
    return {status:0,stdout:args[2]==='symbolic-ref'?'wsched/lab-warm':args[2]==='rev-parse'?(args[3]==='HEAD'?'a'.repeat(40):root):args[2]==='log'?'':' M work\0'};
  }});
  assert.equal(r.find().left[0].info.stale,true);
  fs.utimesSync(path.join(dir,'work'),now/1000,now/1000);
  assert.equal(r.find().left[0].info.stale,false);
  const msg=R.handoff({left:[1,2,3,4].map(latest=>({latest,dir:'dir'+latest,changes:1}))});
  assert.ok(msg.includes('dir4') && !msg.includes('dir1'));
});
test('겹침과 검사 생략 시도는 원격과 사본을 모두 보존한다',async t=>{
  const {m,w,main,wt,push}=fixture(t);
  fs.writeFileSync(path.join(main,'a.txt'),'remote\n');m('commit','-am','remote');m('push','origin','master');
  fs.writeFileSync(path.join(wt,'a.txt'),'local\n');w('commit','-am','local');
  const a=m('rev-parse','origin/master'), b=w('rev-parse','HEAD');
  const r=await push();assert.equal(r.결과,'멈춤');assert.match(r.이유,/얹지 못/);
  assert.equal(await publish.main(['이어올리기','--시험건너뜀','x']),2);
  assert.equal(m('rev-parse','origin/master'),a);assert.equal(w('rev-parse','HEAD'),b);
  assert.ok(!fs.existsSync(w('rev-parse','--git-path','rebase-merge')));
});

// ── 대여 자리(_warm_pool/slot-N)와 보존 자리(_warm_pool-preserved/slot-N-<시각>-<uuid>)에서 돈 회차의 사본 ──
const crypto = require('node:crypto');
const { cleanupWorktree } = require('../tools/클로드예약/실행.js');
function poolFixture(t) {
  const dir = fs.realpathSync(temp(t)), bare = path.join(dir,'remote.git'), main = path.join(dir,'main');
  const run = (cwd,...args) => execFileSync('git',args,{cwd,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  run(dir,'init','--bare','-b','master',bare); run(dir,'init','-b','master',main);
  const m = (...a) => run(main,...a);
  m('config','user.name','tester'); m('config','user.email','test@example.invalid');
  m('config','commit.gpgSign','false'); m('config','core.autocrlf','false'); m('remote','add','origin',bare);
  fs.mkdirSync(path.join(main,'tools'));
  fs.copyFileSync(path.join(__dirname,'../tools/git-storage-policy.json'),path.join(main,'tools/git-storage-policy.json'));
  fs.writeFileSync(path.join(main,'a.txt'),'base\n'); fs.writeFileSync(path.join(main,'.gitignore'),'.tmp/\nout/\n');
  m('add','.'); m('commit','-m','base'); m('push','origin','master');
  const pool = path.join(main,'.tmp','오리진','_warm_pool'), kept = pool + '-preserved';
  fs.mkdirSync(pool,{recursive:true}); fs.mkdirSync(kept,{recursive:true});
  // 실행기처럼 slot-N에서 wsched/<id>-<24자리>로 돌고, 남으면 따뜻한사본풀처럼 worktree move로 보존 자리에 옮긴다.
  const copy = (id, slot, { commit = true, dirty = 0, move = true, token = crypto.randomBytes(12).toString('hex'), at = pool } = {}) => {
    let d = path.join(at,'slot-'+slot);
    m('worktree','add','-b','wsched/'+id+'-'+token,d,'origin/master');
    if (commit) { fs.writeFileSync(path.join(d,id+'-'+token+'.txt'),'work\n'); run(d,'add','.'); run(d,'commit','-m','work '+id); }
    for (let i = 0; i < dirty; i++) fs.writeFileSync(path.join(d,'dirty'+i+'.txt'),'x\n');
    if (move) { const to = path.join(at+'-preserved','slot-'+slot+'-'+Date.now()+'-'+crypto.randomUUID()); m('worktree','move',d,to); d = to; }
    return { dir: d, branch: 'wsched/'+id+'-'+token, head: run(d,'rev-parse','HEAD') };
  };
  const lock = (slot, body) => fs.writeFileSync(path.join(pool,'slot-'+slot+'.slot.lock.json'), body);
  const said = [];
  const realRun = (cmd,args,timeout,cwd) => {
    const r = require('node:child_process').spawnSync(cmd,args,{cwd,timeout,encoding:'utf8',windowsHide:true});
    return { status: r.status, stdout: String(r.stdout||''), stderr: String(r.stderr||''), error: r.error };
  };
  const tools = (id, run = realRun) => R.resumeTools({ id, wtRoot: path.join(dir,'none'), mainRepo: main, repoRoot: path.join(__dirname,'..'),
    nodeBin: process.execPath, run, now: Date.now, say: s => said.push(s) });
  return { dir, main, pool, kept, m, run, copy, lock, said, tools, realRun,
    onOrigin: sha => { try { m('fetch','-q','origin'); m('merge-base','--is-ancestor',sha,'origin/master'); return true; } catch { return false; } } };
}
const tick = () => { const until = Date.now() + 5; while (Date.now() < until); };

test('보존 자리에 남은 커밋을 다음 회차가 찾아 올린다. 접두가 겹친 예약 · 쥔 자리 · 잠금이 깨진 자리 · 사라진 자리는 고르지 않는다', async t => {
  const f = poolFixture(t);
  const other = f.copy('lab-versions', 1);            // 접두 겹침: wsched/lab-versions-<24자리>
  tick(); const held = f.copy('lab', 2, { move: false }); // 다른 회차가 쥔 slot-2
  f.lock(2, JSON.stringify({ holderId: 'wsched/lab', pid: process.pid, host: os.hostname(), token: 'x', acquiredAt: Date.now(), expiresAt: Date.now() + 3600_000 }));
  tick(); const broken = f.copy('lab', 3, { move: false }); f.lock(3, '{깨진');
  tick(); const gone = f.copy('lab', 1); fs.rmSync(gone.dir, { recursive: true, force: true }); // prunable
  tick(); const short = f.copy('lab', 1, { token: 'a'.repeat(23) });   // 꼬리가 24자리가 아니다
  tick(); const free = f.copy('lab', 4, { move: false, commit: false, dirty: 1 }); // 잠금 없는 slot-4는 센다
  tick(); const target = f.copy('lab', 1);
  const r = f.tools('lab');
  const { left, first } = r.find({});
  assert.deepEqual(left.map(x => x.wt.dir).sort(), [target.dir, free.dir].sort());
  assert.equal(first.wt.dir, target.dir); assert.equal(first.wt.branch, target.branch); assert.equal(first.wt.pool, 'preserved');
  assert.ok(f.said.some(s => s.includes(broken.dir) && s.includes('확인 못 함')), f.said.join('\n'));
  assert.ok(f.said.some(s => s.includes(held.dir) && s.includes('쓰는 중')));
  assert.ok(f.said.some(s => s.includes(gone.dir) && s.includes('prunable')));
  assert.deepEqual(R.previousNames(path.join(f.dir,'none'),'lab-versions',{ mainRepo: f.main, run: f.realRun }).map(x => x.dir), [other.dir]);
  assert.equal(R.previousNames(path.join(f.dir,'none'),'lab',{}).length, 0, '저장소를 주지 않으면 대여 자리를 보지 않는다');
  // 워커를 띄우기 전에 그 커밋을 올린다
  const before = r.push(first.wt, first.info, 3600_000);
  assert.equal(before.ok, true, JSON.stringify(before));
  assert.equal(before.branch, target.branch);
  assert.equal(f.onOrigin(target.head), true);
  for (const x of [other, held, broken, short, gone]) assert.equal(f.onOrigin(x.head), false, x.branch);
});

test('대여 자리에서 보존 자리로 옮겨도 같은 가지 · 같은 커밋이면 실패 수가 1→2로 이어지고, 사본이 남는 동안 빠지지 않는다', t => {
  const f = poolFixture(t);
  const id = 'lab', token = crypto.randomBytes(12).toString('hex');
  const slot = f.copy(id, 3, { move: false, token });
  const slotInfo = f.tools(id).inspect({ dir: slot.dir, branch: slot.branch });
  assert.equal(slotInfo.commits, 1); assert.equal(slotInfo.branch, slot.branch);
  // 회차 A: 워커 뒤 이어 올리기가 시간에 걸렸다. 실행기는 옮기기 전 자리(slot-3)를 left에 적는다.
  assert.equal(f.tools(id).find().first,undefined,'대여 직전 자리는 조회만 한다');
  assert.equal(R.handoff({left:[{...slotInfo,movable:true,changes:1}]}),'');
  const state = {};
  R.update(state, { after: { ...slotInfo, ok: false, reason: 'timeout' }, left: [slotInfo] });
  assert.deepEqual(state.pendingPushes.map(x => [x.branch, x.fails]), [[slot.branch, 1]]);
  // 따뜻한사본풀이 다음 대여 때 보존 자리로 옮긴다.
  const to = path.join(f.kept, 'slot-3-' + Date.now() + '-' + crypto.randomUUID());
  f.m('worktree', 'move', slot.dir, to);
  // 이 회차는 올려 보지 못했어도(예: 남은 시간 부족) 남은 사본 목록으로 기록이 새 자리를 따라간다.
  const moved = f.tools(id).find(state);
  R.update(state, { left: moved.left.map(x => x.info) });
  assert.deepEqual(state.pendingPushes.map(x => [x.branch, x.fails, x.dir]), [[slot.branch, 1, to]]);
  // 회차 B: 새 자리에서 찾고, 올리기가 또 시간에 걸린다.
  const fail = (cmd, args, ms, cwd) => cmd === process.execPath ? { status: 124, stdout: '' } : f.realRun(cmd, args, ms, cwd);
  const r = f.tools(id, fail);
  const b = r.find(state);
  assert.equal(b.first.wt.dir, to);
  const before = r.push(b.first.wt, b.first.info, 3600_000);
  assert.equal(before.reason, 'timeout');
  R.update(state, { before, left: b.left.map(x => x.info) });
  assert.deepEqual(state.blockedPushes.map(x => [x.branch, x.fails, x.dir]), [[slot.branch, 2, to]]);
  assert.deepEqual(state.pendingPushes, []);
  // 회차 C: 두 번 실패한 사본은 다시 올리지 않되, 남아 있는 동안 목록에 남는다.
  const c = r.find(state);
  assert.equal(c.first, undefined); assert.equal(c.left[0].info.blocked, 'timeout');
  R.update(state, { left: c.left.map(x => x.info) });
  assert.equal(state.blockedPushes.length, 1); assert.equal(state.lastPendingPush.dir, to);
  // 옛 state.json(가지 없이 dir만)도 읽는다: 같은 폴더 · 같은 커밋이면 이어 센다.
  const old = { pendingPushes: [{ dir: to, head: slot.head, commits: 1, fails: 1, ok: false, reason: 'timeout' }] };
  R.update(old, { before, left: b.left.map(x => x.info) });
  assert.deepEqual(old.blockedPushes.map(x => [x.branch, x.fails]), [[slot.branch, 2]]);
  // 조회 실패나 잠금 중은 사본이 사라졌다는 근거가 아니다.
  R.update(state,{left:[],failed:true});
  assert.equal(state.blockedPushes.length,1);
  R.update(state,{left:[{dir:to,branch:'wsched/other',commits:1}],unknown:[slot]});
  assert.equal(state.blockedPushes.length,1);
  assert.equal(R.sameCopy(slot,{dir:slot.dir,branch:'wsched/other'}),false);
  // 사본이 사라지면 그때 빠진다.
  R.update(state, { left: [] });
  assert.equal(state.blockedPushes.length, 0); assert.equal(state.lastPendingPush, undefined);
});

test('올린 뒤 깨끗한 보존 사본만 지우고, 미커밋 · 확인 안 된 무시 파일이 있거나 대여 자리면 남긴다', async t => {
  const f = poolFixture(t);
  const end = (cmd, args, o) => args[0] === path.join('tools', '예약사본.js')
    ? { status: 0, stdout: JSON.stringify({ 결과: '지워도 됨', 남은것: [] }), stderr: '' }
    : require('node:child_process').spawnSync(cmd, args, { ...o, encoding: 'utf8', windowsHide: true });
  const log = []; const logStream = { write: s => log.push(s) };
  const clean = wt => cleanupWorktree({ wt, mainRepo: f.main, wtRoot: path.join(f.dir, 'none'), nodeBin: process.execPath, env: process.env, spawnSyncImpl: end, logStream });
  const r = f.tools('lab');
  const pushed = f.copy('lab', 1); tick();
  const dirty = f.copy('lab', 2); tick();
  const ignored = f.copy('lab', 3); tick();
  const slot = f.copy('lab', 4, { move: false });
  fs.writeFileSync(path.join(dirty.dir, 'new.txt'), 'x\n');
  fs.mkdirSync(path.join(ignored.dir, 'out')); fs.writeFileSync(path.join(ignored.dir, 'out', '결과.mp4'), 'v');
  const found = r.find({}).left;
  assert.equal(found.length, 4);
  for (const x of found) {
    const result = r.push(x.wt, x.info, 3600_000);
    if (x.wt.dir === slot.dir) {
      assert.equal(result.reason,'moving_slot');
      assert.equal(f.onOrigin(slot.head),false,'잠금이 없는 대여 자리에서 직접 올리지 않는다');
    } else assert.equal(result.ok, true, x.wt.dir);
  }
  const by = d => found.find(x => x.wt.dir === d).wt;
  const a = clean(by(pushed.dir));
  assert.equal(a.removed, true, JSON.stringify(a)); assert.equal(fs.existsSync(pushed.dir), false);
  assert.equal(f.m('branch', '--list', pushed.branch), '', '검증한 커밋의 가지도 지운다');
  const b = clean(by(dirty.dir));
  assert.equal(b.removed, false); assert.equal(b.checks.clean, false); assert.ok(fs.existsSync(path.join(dirty.dir, 'new.txt')));
  const c = clean(by(ignored.dir));
  assert.equal(c.removed, false); assert.deepEqual(c.unchecked, ['out/']); assert.ok(fs.existsSync(path.join(ignored.dir, 'out', '결과.mp4')));
  const d = clean(by(slot.dir));
  assert.equal(d.removed, false); assert.equal(d.checks.safePath, false); assert.ok(fs.existsSync(slot.dir), 'slot-N 자체는 지우지 않는다');
  // 보존 자리 이름을 흉내 낸 다른 폴더나 링크는 지울 자리로 보지 않는다.
  const fake = path.join(f.kept, 'slot-1-x'); fs.mkdirSync(fake);
  assert.equal(R.preservedPathOk({ ...by(dirty.dir), dir: fake }), false);
  const link = path.join(f.kept, 'slot-9-1-' + crypto.randomUUID());
  fs.symlinkSync(dirty.dir, link, 'junction');
  assert.equal(R.preservedPathOk({ ...by(dirty.dir), dir: link }), false);
  assert.equal(R.preservedPathOk(by(dirty.dir)), true);
  assert.equal(R.preservedPathOk({ ...by(dirty.dir), preservedRoot: f.pool }), false);
});

test('미커밋만 남은 보존 사본은 자리와 파일 수가 다음 워커 지시문 머리에 실린다', t => {
  const f = poolFixture(t);
  const retro = f.copy('session-retro', 2, { commit: false, dirty: 5 });
  const r = f.tools('session-retro');
  const { left, first } = r.find({});
  assert.equal(first, undefined, '커밋이 없으면 올리지 않는다');
  assert.deepEqual(left.map(x => [x.wt.dir, x.info.commits, x.info.changes]), [[retro.dir, 0, 5]]);
  const head = R.handoff({ left: left.map(x => x.info) });
  assert.ok(head.startsWith('남은 사본 ' + retro.dir + '에서 미완성 파일 5개'), head);
});

test('풀을 다른 드라이브로 옮긴 뒤에도 저장소 안의 옛 자리에 남은 사본까지 찾고, 번호가 같은 자리의 잠금을 섞지 않는다', t => {
  const f = poolFixture(t);
  const copies = path.join(f.dir,'copies'), pool = path.join(copies,'_warm_pool');
  for (const d of [pool, pool+'-preserved', path.join(f.main,'node_modules')]) fs.mkdirSync(d,{recursive:true});
  fs.symlinkSync(path.join(f.main,'node_modules'), path.join(copies,'node_modules'), 'junction');
  const before = process.env.SYNK_CLAUDE_SCHED_WT_ROOT;
  t.after(() => { if (before === undefined) delete process.env.SYNK_CLAUDE_SCHED_WT_ROOT; else process.env.SYNK_CLAUDE_SCHED_WT_ROOT = before; });
  process.env.SYNK_CLAUDE_SCHED_WT_ROOT = copies;
  const old = f.copy('lab', 1); tick();
  const oldSlot = f.copy('lab', 2, { move: false }); tick();
  const now = f.copy('lab', 1, { at: pool }); tick();
  const held = f.copy('lab', 2, { at: pool, move: false });
  fs.writeFileSync(path.join(pool,'slot-2.slot.lock.json'),
    JSON.stringify({ holderId: 'wsched/lab', pid: process.pid, host: os.hostname(), token: 'x', acquiredAt: Date.now(), expiresAt: Date.now() + 3600_000 }));
  const { left, first } = f.tools('lab').find({});
  assert.deepEqual(left.map(x => x.wt.dir).sort(), [old.dir, oldSlot.dir, now.dir].sort());
  assert.ok(f.said.some(s => s.includes(held.dir) && s.includes('쓰는 중')), f.said.join('\n'));
  assert.deepEqual([old, now].map(c => left.find(x => x.wt.dir === c.dir).wt.preservedRoot), [f.kept, pool+'-preserved']);
  assert.ok(left.filter(x => x.wt.pool === 'preserved').every(x => R.preservedPathOk(x.wt)));
  assert.equal(first.wt.pool, 'preserved');
  const logs = [];
  assert.equal(R.findOnly(['--찾기만', '--저장소', f.main], { log: s => logs.push(s) }), 0);
  const j = JSON.parse(logs[0]);
  assert.deepEqual([j.보존자리_폴더수, j.보존자리_찾은수, j.대여자리_찾은수, j.같음], [2, 2, 1, true]);
});

test('git worktree list --porcelain -z 꼴: Windows 경로 · 잠김 · 사라진 자리 · 분리 HEAD · 빈 출력', () => {
  const out = ['worktree C:/SYNK/main','HEAD ' + 'a'.repeat(40),'branch refs/heads/master','',
    'worktree C:/SYNK/main/.tmp/오리진/_warm_pool/slot-1','HEAD ' + 'b'.repeat(40),'detached','',
    'worktree C:/SYNK/x y','HEAD ' + 'c'.repeat(40),'branch refs/heads/l','locked why','',
    'worktree C:/SYNK/gone','HEAD ' + 'd'.repeat(40),'branch refs/heads/p','prunable gitdir file points to non-existent location','',''].join('\0');
  const list = R.parseWorktreeList(out);
  assert.deepEqual(list.map(x => x.path), ['C:/SYNK/main','C:/SYNK/main/.tmp/오리진/_warm_pool/slot-1','C:/SYNK/x y','C:/SYNK/gone']);
  assert.equal(list[1].detached, true); assert.equal(list[2].locked, 'why'); assert.match(list[3].prunable, /non-existent/);
  assert.deepEqual(R.parseWorktreeList(''), []); assert.deepEqual(R.parseWorktreeList(undefined), []);
  const said = [];
  assert.deepEqual(R.poolCopies({ mainRepo: '/x', id: 'lab', run: () => ({ status: 128, stdout: '' }), say: s => said.push(s) }).found, []);
  assert.match(said[0], /확인 못 함/);
  assert.deepEqual(R.previousNames('/없음', '', {}), []);
});

test('찾기만은 올리지 않고 보존 자리 폴더 수와 찾은 수를 함께 보인다', t => {
  const f = poolFixture(t);
  const a = f.copy('lab', 1); tick(); f.copy('session-retro', 2, { commit: false, dirty: 1 });
  const logs = [];
  assert.equal(R.findOnly(['--찾기만', '--저장소', f.main], { log: s => logs.push(s) }), 0);
  const j = JSON.parse(logs[0]);
  assert.equal(j.보존자리_폴더수, 2); assert.equal(j.보존자리_찾은수, 2); assert.equal(j.같음, true);
  assert.equal(f.onOrigin(a.head), false, '찾기만은 올리지 않는다');
  logs.length = 0;
  R.findOnly(['--찾기만', 'lab', '--저장소', f.main], { log: s => logs.push(s) });
  assert.deepEqual(JSON.parse(logs[0]).못찾은_보존폴더,[]);
  assert.equal(R.findOnly(['--찾기만','--help'],{log:()=>{}}),2);
  assert.equal(R.findOnly(['--찾기만','--저장소'],{log:()=>{}}),2);
  assert.deepEqual(JSON.parse(logs[0]).사본.map(x => [x.예약, x.커밋]), [['lab', 1]]);
});
