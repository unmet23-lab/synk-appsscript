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
        :args[2]==='log'?String(Math.floor(now/1000)-(p.endsWith('warm')?260000:p.endsWith('456')?200:10)):' M work\0';
      return {status:0,stdout};
    }});
  const {left,first}=r.find();
  assert.equal(left.length,3);assert.equal(left.filter(x=>x.info.stale).length,1);
  assert.match(first.wt.dir,/123$/);
  const before=r.push(first.wt,first.info,3600000);
  assert.deepEqual(calls,[{ms:R.PUSH_MS,cwd:first.wt.dir}]);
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
