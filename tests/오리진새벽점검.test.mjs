import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {이름} from '../tools/lib/오리진Decision2.mjs';
import {새벽기준,추천원본} from '../tools/lib/오리진엔진기록.mjs';
import {미반영확인,미반영안내} from '../tools/lib/오리진미반영.mjs';
import {대조항목,관련지적} from '../tools/lib/추천지적대조.mjs';
import {효과집계} from '../tools/lib/오리진판단효과.mjs';

const at=s=>Date.parse('2026-12-18T'+s+'+09:00');
const t=at('02:30:00'),m=60000,id='261217-ALL-demo';
const 추천={id,구분:'guard',코드:'a'.repeat(16),유형:null};
const 어제={날:'2026-12-17',상태:'성공',시각:'2026-12-17T04:05:00+09:00',연결:[추천]};
const 오늘={날:'2026-12-18',상태:'미관측'};
test('한국 자정부터 04시 05분 직전까지만 확정된 전날 자료를 허용한다',()=>{
  const 선택=(시각,금일=오늘,전날=어제,현재='조회 전',이전='성공')=>새벽기준(시각,금일,전날,현재,이전);
  for(const 시각 of [at('00:00:00'),t,at('04:04:59')]) assert.equal(선택(시각),true);
  for(const 시각 of [at('04:05:00'),at('14:30:00')]) assert.equal(선택(시각),false);
  for(const 상태 of ['성공','읽기 실패','집계 확인 필요','중지']) assert.equal(선택(t,{...오늘,상태}),false);
  for(const 변경 of [{날:'2026-12-16'},{연결:[]},{연결시각:'2026-12-18T02:00:00+09:00'},
    {목록:[{게시학습:{상태:'분류 확인 필요'}}]},{연결상태:'기획 대조 확인 필요'},{상태:'기존 기준 유지'}])
    assert.equal(선택(t,오늘,{...어제,...변경}),false);
  assert.equal(선택(t,오늘,어제,'성공'),false);
  assert.equal(선택(t,오늘,어제,'조회 전','판단 확인 필요'),false);
});
test('실제 날짜별 파일에서 전날 엔진과 판단 날짜를 함께 고르고 당일 기록이 생기면 전환한다',async ctx=>{
  const 폴더=fs.mkdtempSync(path.join(os.tmpdir(),'origin-dawn-')),dir=path.join(폴더,'engine');
  ctx.after(()=>fs.rmSync(폴더,{recursive:true,force:true}));
  fs.mkdirSync(dir);
  const 시험={폴더,dir,env:{}};
  const 저장=(날,값)=>fs.writeFileSync(path.join(폴더,날+'.json'),JSON.stringify({버전:1,모델:이름,답:[],날,상태:값}));
  const 엔진=날=>fs.writeFileSync(path.join(dir,날+'.json'),JSON.stringify({...어제,판:1,날,목록:['motif','taste','guard','fluency'].map(종류=>({종류}))}));
  저장(어제.날,'성공'); 엔진(어제.날);
  const 밤=await 추천원본(t,undefined,시험);
  assert.deepEqual([밤.엔진.날,밤.추천기준.전날사용,밤.조회시각],[어제.날,true,t-86400000]);
  assert.equal((await 추천원본(at('04:05:00'),undefined,시험)).추천기준.전날사용,false);
  저장(오늘.날,'기존 기준 유지');
  assert.equal((await 추천원본(t,undefined,시험)).엔진.날,오늘.날);
  엔진(오늘.날);
  assert.equal((await 추천원본(t,undefined,시험)).조회시각,t);
});
test('새벽 원본을 쓰더라도 오늘 작업의 후보 변경과 보류는 빼고 관측일과 채택을 늘리지 않는다',()=>{
  const 집계=(상태,기준날,코드)=>효과집계([어제,오늘],[{id,머리:{상태}}],t,{기준날,표시:new Map([[id,new Set([코드])]])});
  const v=집계('기획됨',어제.날,추천.코드);
  assert.deepEqual([v.현재.추천,v.전체.추천,v.전체.적용,v.관측일],[1,1,0,1]);
  assert.equal(집계('기획됨',어제.날,'다른 코드').현재.추천,0);
  assert.equal(집계('보류',어제.날,추천.코드).현재.추천,0);
  assert.equal(집계('기획됨',오늘.날,추천.코드).현재.추천,0);
});
const 지적=문제=>({문제,처리:'반영',등급:'P2'});
test('검수 한 묶음에서 중복한 지적은 한 번만 대조하고 관련성만으로 재발을 확정하지 않는다',()=>{
  const 자료={};
  const 문장='회귀 시험이 약해져서 이 오류를 잡지 못한다';
  for(const 분 of [-1,0,4]) 관련지적([지적(문장),지적(문장),{...지적('번역 누락'),처리:'안함'},지적('다른 지적')],t+분*m,자료);
  assert.equal(자료.관련시각.size,1);
  const 기록=[{종류:'적음',글:'판단적용 '+추천.코드+' abcdef0',ms:t},
    {ms:t+5*m,날:오늘.날,이전:'검수중',상태:'반영됨',덧말:{검수:'고쳐서 통과(2회)'}}];
  const 조회=(이력,전체기록=기록)=>효과집계([어제],[{id,머리:{상태:'반영됨'},전체기록}],t+10*m,
    {이력:new Map([[id,이력]]),확인:()=>({sha:'a'.repeat(40),ms:t-m})});
  const r=조회(자료);
  assert.equal(r.전체.적용,1);
  assert.deepEqual(r.목록[0].관련지적후보,{적용전:1,같은분:1,적용후:1});
  assert.equal(r.전체.같은유형재지적확인,0);
  assert.equal(조회({}).목록[0].관련지적후보,null);
  assert.equal(조회(자료,기록.slice(0,1)).목록[0].관련지적후보,null);
  assert.equal(조회(자료,[...기록,{종류:'적음',글:'판단철회 '+추천.코드,ms:t+7*m}]).재발분석.관련검수확인,0);
  assert.ok(!JSON.stringify(r).includes(문장));
});
test('엔진 네 가지와 다른 부서의 방법별로 관련 지적을 구분한다',()=>{
  const 항목들=[['fluency','번역 누락'],['motif','기획 후보 누락'],['taste','게시 형식별 반응률 오류'],['guard','회귀 시험 약화'],
    ['사례','준비 메모 전달되지 않음','261204-MARKETING-ad-fit-check'],
    ['사례','첫해 비용 계산 오류','261204-LIFE-study-cost-check'],
    ['사례','모의시험 진입 실패','261210-ACADEMY-topik-mock-doors'],
    ['사례','체험 링크 누락','261206-ACADEMY-site-doors-to-try-screens'],
    ['사례','동일 과제의 조건이 다르다','261208-SHIFT-golden-task-benchmark']];
  for (const [구분,문제,사례] of 항목들) {
    const 기록={};
    관련지적([지적(문제)],t,기록);
    assert.deepEqual([...기록.관련시각.keys()],[대조항목({구분,사례})]);
  }
  assert.equal(대조항목({구분:'사례',사례:'unknown'}),null);
});

test('예약 사본이 사라져도 가지의 기록을 찾고, 최근 작업과 다른 가지는 건드리지 않는다',ctx=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'origin-missing-'));
  ctx.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const env={...process.env,GIT_AUTHOR_DATE:new Date(t).toISOString(),GIT_COMMITTER_DATE:new Date(t).toISOString()};
  for(const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY']) delete env[k];
  const run=(input,...a)=>execFileSync('git',['-c','user.name=test','-c','user.email=x@example.invalid','-c','core.hooksPath=.git/no-hooks',
    '-c','commit.gpgSign=false',...a],{env,cwd:root,input,encoding:'utf8',stdio:'pipe'}).trim();
  const git=(...a)=>run(undefined,...a);
  git('init','-q');
  const 실패=미반영확인(root,t),안내={요점:[]};
  assert.equal(실패.상태,'조회 실패');
  미반영안내(안내,실패);
  assert.match(안내.요점[0],/확인하지 못/);
  const file=path.join(root,'docs/오리진/판',id+'.md');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const set=(state,msg)=>{fs.writeFileSync(file,'# 시험\n- 상태: '+state+'\n## 기록\n- 2026-12-17 00:00 worker: '+state+'\n');git('add','.');git('commit','-qm',msg)};
  set('만드는중','start');
  const base=git('rev-parse','HEAD');
  git('update-ref','refs/remotes/origin/master',base);
  set('반영됨','sample');
  const hash=git('rev-parse','HEAD');
  const names=['enter-'+'b'.repeat(24),'other-'+'a'.repeat(24),
    ...Array.from({length:20},(_,n)=>'shift-'+n.toString(16).padStart(24,'0'))];
  run(names.map(n=>'create refs/heads/wsched/origin-build-'+n+' '+hash+'\n').join(''),'update-ref','--stdin');
  const 최근=미반영확인(root,t+m);
  assert.equal(최근.상태,'정상',JSON.stringify(최근));
  assert.equal(최근.대기,1);
  const 조회=()=>미반영확인(root,t+5*3600000);
  const v=조회(),보고={요점:[]};
  assert.equal(v.상태,'정상',JSON.stringify(v));
  assert.equal(v.목록.length,1);
  미반영안내(보고,v);
  assert.ok(보고.요점[0].includes(hash.slice(0,10)));
  assert.equal(git('status','--porcelain'),'');
  git('checkout','-q','--detach',base);
  set('반영됨','recovered');
  git('update-ref','refs/remotes/origin/master','HEAD');
  const 복구=조회();
  assert.equal(복구.상태,'정상',JSON.stringify(복구));
  assert.equal(복구.목록.length,0);
  assert.equal(git('rev-parse','wsched/origin-build-enter-'+'b'.repeat(24)),hash);
});
