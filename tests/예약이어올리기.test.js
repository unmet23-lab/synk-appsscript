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
  assert.ok(R.handoff(round).includes(first.wt.dir));assert.match(R.handoff(round),/conflict/);
  assert.equal(R.outcome(124,{},{ok:true}),'timeout_pushed');
  assert.equal(R.outcome(0,null,before),'push_failed');assert.equal(R.outcome(124,null,null),'timeout');
});
test('두 커밋을 원격 최신 위에 올리고 메시지와 미완성 파일을 보존한다',async t=>{
  const {m,w,main,wt,push}=fixture(t);
  fs.writeFileSync(path.join(main,'other.txt'),'remote\n'); m('add','.'); m('commit','-m','other');m('push','origin','master');
  for(const title of ['first','second']){
    fs.writeFileSync(path.join(wt,title+'.txt'),title+'\n');w('add','.');w('commit','-m',title);
  }
  fs.writeFileSync(path.join(wt,'a.txt'),'working\n');
  const r=await push();assert.equal(r.결과,'올림',JSON.stringify(r));assert.equal(r.원격확인,true);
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
