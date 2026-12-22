import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import 판 from '../tools/오리진판.js';
import {다른세션대조,검수대조} from '../tools/lib/다른세션대조.mjs';
import {근거조회,효과집계} from '../tools/lib/오리진판단효과.mjs';
import {다른세션기록} from '../tools/lib/세션별추천.mjs';
import {기여집계,추천날짜표} from '../tools/lib/오리진채택기회.mjs';

const id='261217-ALL-example',날='2026-12-17',t=Date.parse(날+'T11:00:00+09:00'),m=60000;
const code='a'.repeat(16),sha='b'.repeat(40);
const hash=s=>createHash('sha256').update(s).digest('hex');
const 메모=(글,n=6)=>({종류:'적음',글,ms:t+n*m});
const 담당={종류:'상태',상태:'보류',글:'판 밖에서 만든다: 예시',ms:t};
const 반영=메모('판 밖에서 만들어 master에 올렸다(커밋 '+sha.slice(0,9)+', 완료)');
const 적용=메모('판단적용 '+code+' '+sha.slice(0,9),7);
const 장=(기록=[담당,반영,적용],상태='보류')=>({id,머리:{상태},전체기록:기록});
const 건=()=>({id,구분:'원인',유형:'종류',코드:code,처음:t-m,상태:'적용',커밋:sha,적용시각:t+7*m,유효:'작업 보류',진행:'보류'});
const 변경=()=>({sha,ms:t+4*m,장:장(),파일:['src/a.js'],본문:'기능 (검수 demo-a) [판단 '+code+']',지문:()=>hash('code')});
function 검수(ctx,내용='code') {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'origin-other-'));
  ctx.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const dir=path.join(root,'.tmp','검수','demo-a');
  fs.mkdirSync(dir,{recursive:true});
  const put=(file,v)=>fs.writeFileSync(path.join(dir,file+'.json'),JSON.stringify(v));
  put('묶음',{도구:'tools/검수묶음.mjs',이름:'demo-a',만든때:new Date(t+3*m).toISOString(),
    묶음:[{이름:'A',파일들:['src/a.js'],표식:'end',sha256:hash('input')}],
    증명:{파일:[{경로:'src/a.js',역할:'소스',해시꼴:'utf8-lf',sha256:hash(내용)}]}});
  put('지적표',{이름:'demo-a',지적:[]});
  put('GPT-A',{묶음:'A',상태:'읽음',표식:'end',표식맞음:true,입력sha256:hash('input')});
  return {root,put};
}
function 실행({p=장(),현황=p,r=건(),v=변경(),root=null,목록=[r],실패=false}={}) {
  const 집계={목록,시작:날,유효성:{'작업 보류':목록.length}};
  const mock={별도:()=>({판읽기(){if(실패)throw Error('read');return 현황;},변경:()=>v,끝내기(){}})};
  const out=다른세션대조(집계,[p],root,t+12*m,mock);
  const 기회=기여집계(집계,[p],[],[],t+12*m,()=>'',()=>({상태:'정상',후보:new Map()})).채택기회;
  return {...out,목록,집계,기회};
}
test('다른 세션 담당이 적힌 보류만 분리하고 구현 기회는 늘리지 않는다',()=>{
  const a=실행({p:장([담당]),r:{...건(),상태:'적용 미확인'}});
  assert.equal(a.요약.추천,1); assert.equal(a.기회.사유['다른 세션 담당'],1);
  assert.equal(a.기회.기회,0);assert.equal(a.기회.채택률,null);
  for(const p of [장([{...담당,글:'결과 대기'}]),장([담당,{...담당,ms:t+m,글:'중단'}]),장([메모(담당.글)])]){
    const b=실행({p,r:{...건(),상태:'적용 미확인'}});
    assert.equal(b.요약.작업,0);assert.equal(b.기회.사유['작업 보류'],1);
  }
});
test('원격 대조 실패와 로컬에만 있는 담당은 구분한다',()=>{
  const x=실행({실패:true,r:{...건(),상태:'적용 미확인'}});
  assert.equal(x.상태,'일부 확인 필요');assert.equal(x.기회.사유['담당 확인 필요'],1);
  assert.equal(실행({현황:장([{...담당,글:'중단'}])}).요약.작업,0);
});
test('여러 추천의 같은 커밋은 반영 한 건이고 검수 파일 일치만으로 활용이 되지 않는다',ctx=>{
  const {root}=검수(ctx);
  const rows=[건(),{...건(),코드:'c'.repeat(16),상태:'적용 미확인'}];
  const v=실행({root,p:장([담당,반영,반영,적용]),목록:rows});
  assert.deepEqual(v.요약,{작업:1,현재담당작업:1,추천:2,반영작업:1,검수대조작업:1,표식확인:1,활용확인:1,활용미확인:1});
  assert.equal(v.기회.다른세션활용확인,1);assert.equal(v.기회.채택,0);
  assert.equal(실행({root,v:{...변경(),본문:'기능 (검수 demo-a)'}}).요약.활용확인,0);
  assert.equal(실행({root,p:장([담당,반영])}).요약.활용확인,0);
  assert.equal(실행({root,p:장([담당,반영,적용,메모('판단철회 '+code,8)])}).요약.활용확인,0);
});
test('다른 파일 내용과 입력 지문 불일치, 검수 자료 없음은 활용 미확인이다',ctx=>{
  const {root,put}=검수(ctx);
  assert.equal(실행({root,v:{...변경(),지문:()=>hash('old')}}).요약.검수대조작업,0);
  put('GPT-A',{묶음:'A',상태:'읽음',표식맞음:true,표식:'end',입력sha256:hash('other')});
  assert.equal(실행({root}).요약.활용확인,0);
  for (const x of [실행(),실행({root:path.join(root,'빈사본')})]) {
    assert.equal(x.상태,'정상');assert.equal(x.요약.반영작업,1);assert.equal(x.요약.활용확인,0);
  }
});
test('보관 자료에서 같은 이름이 반복돼도 내용이 일치하는 회차를 찾는다',ctx=>{
  const {root}=검수(ctx);
  const 폴더=path.join(root,'.tmp','검수');
  for(let n=1;n<=12;n++) {
    const dest=path.join(폴더,'demo-a__'+n);
    fs.cpSync(path.join(폴더,'demo-a'),dest,{recursive:true});
    if (n!==6) fs.writeFileSync(path.join(dest,'묶음.json'),'{}');
  }
  fs.writeFileSync(path.join(폴더,'demo-a','묶음.json'),'{}');
  assert.equal(검수대조([{폴더,보관:true}],'demo-a',변경(),t,t+12*m),true);
});
test('시작 전이나 보고 후의 변경, 다른 회차의 결과와 추천보다 앞선 작업은 제외한다',ctx=>{
  const {root}=검수(ctx);
  for(const v of [null,{...변경(),ms:t-1},{...변경(),ms:t+9*m},{...변경(),장:장([{...담당,ms:t+m}])}])
    assert.equal(실행({v,root}).요약.반영작업,0);
  assert.equal(실행({r:{...건(),처음:t+5*m},root}).요약.활용확인,0);
});
test('보류가 끝나면 현재 담당에서 빼고 확인된 과거 증거는 유지한다',ctx=>{
  const {root}=검수(ctx);
  const p=장([담당,반영,적용,{종류:'상태',상태:'반영됨',ms:t+8*m}],'반영됨');
  const v=실행({p,root,r:{...건(),진행:'반영됨',유효:'단계 종료'}});
  assert.equal(v.요약.현재담당작업,0);assert.equal(v.요약.활용확인,1);
});
test('반영됨으로 닫은 줄에만 적힌 올린 커밋도 이 담당의 반영으로 본다',()=>{
  const 닫음={종류:'상태',상태:'반영됨',글:'완료 조건을 확인했다 (올린 커밋 '+sha.slice(0,10)+')',ms:t+8*m};
  assert.equal(실행({p:장([담당,닫음],'반영됨')}).요약.반영작업,1);
  assert.equal(실행({p:장([담당,{...닫음,상태:'기획됨'}],'기획됨')}).요약.반영작업,0);
});
test('임시 저장소의 원격 판, 담당 시각, 커밋 표식과 검수본을 끝까지 대조한다',ctx=>{
  const {root}=검수(ctx);
  const env={...process.env,GIT_AUTHOR_DATE:new Date(t+4*m).toISOString(),GIT_COMMITTER_DATE:new Date(t+4*m).toISOString()};
  for (const k of Object.keys(env)) if(/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(k)) delete env[k];
  const git=(...args)=>execFileSync('git',['-c','user.name=test','-c','user.email=a@example.invalid','-c','core.hooksPath=.git/none','-c','commit.gpgSign=false',...args],{cwd:root,env,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','-q');
  git('commit','--allow-empty','-qm','초기');
  const 이전=git('rev-parse','HEAD');
  const file='docs/오리진/판/'+id+'.md';
  fs.mkdirSync(path.join(root,'docs/오리진/판'),{recursive:true});
  fs.mkdirSync(path.join(root,'src'));
  fs.writeFileSync(path.join(root,'src/a.js'),'code');
  const head='# 확인\n- 상태: 보류\n## 만들 것\n- `src/a.js`\n## 기록\n- '+날+' 11:00 개발: 보류 — 글: 판 밖에서 만든다: 확인\n';
  fs.writeFileSync(path.join(root,file),head);
  git('add','docs','src');git('commit','-qm','변경 (검수 demo-a) [판단 '+code+']');
  const key=git('rev-parse','HEAD').slice(0,10);
  const 안내=다른세션기록(판.장풀기(head,file),[{코드:code}],{날},t+m);
  const text=head+'- '+날+' 11:01 개발: 적음 — '+안내.조회문구+'\n- '+날+' 11:06 개발: 적음 — 참고 커밋 '+이전+' aaaaaaaa11111 [판단 '+code+']\n- '+날+' 11:07 개발: 적음 — 판단적용 '+code+' '+key+'\n'+
    '- '+날+' 11:08 개발: 적음 — '+안내.검수문구.replace('<커밋>',key).replace('<수정횟수>','2')+'\n';
  fs.writeFileSync(path.join(root,file),text);
  git('commit','-am','기록'); git('update-ref','refs/remotes/origin/master','HEAD');
  git('commit','--allow-empty','-qm','아직 원격에 없음');
  const p=판.장풀기(text,file),확인=근거조회(root);
  const 원격=확인.별도(Infinity);
  assert.equal(원격.변경(git('rev-parse','HEAD'),id),null);
  원격.끝내기();
  const 날들=[{날,시각:new Date(t-m).toISOString(),연결:[{id,코드:code,구분:'원인',유형:'종류'}]}];
  const 집계=효과집계(날들,[p],t+10*m,{확인});
  const 표=추천날짜표(집계,날들,[],t+10*m,()=>'');
  const a=다른세션대조(집계,[p],root,t+10*m,확인,표,new Map([[id,new Set([code])]]));
  const 결과=기여집계(집계,[p],날들,[],t+10*m,()=>'',()=>({상태:'정상',후보:new Map()}));
  const {일반구현,다른세션}=결과.경로비교;
  assert.equal(일반구현.전달,0);assert.equal(다른세션.전달,1);
  assert.equal(다른세션.채택률,1);assert.equal(다른세션.수정횟수,2);
  assert.equal(다른세션.표시가능,1);
  assert.equal(a.상태,'정상');assert.equal(a.요약.활용확인,1);assert.equal(a.요약.검수대조작업,1);
  assert.ok(!JSON.stringify(a).includes(root));
  assert.equal(git('status','--porcelain','--','src','docs'),'');
});
