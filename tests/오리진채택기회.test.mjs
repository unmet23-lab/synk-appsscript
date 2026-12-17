import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {구현기록,기여집계} from '../tools/lib/오리진채택기회.mjs';
import {새벽기준,추천원본} from '../tools/lib/오리진엔진기록.mjs';
import {효과집계,누락대조,근거조회,근거안내} from '../tools/lib/오리진판단효과.mjs';

const 날='2026-12-17', t=Date.parse(날+'T10:00:00+09:00'), m=60000, id='261217-ALL-sample';
const 지문=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0,16);
const 모델='gemini-decision-2';
const 상태=(상태,ms=t+m,검수)=>({종류:'상태',날,상태,ms,...(검수&&{이전:'검수중',덧말:{검수}})});
const 적기=(글,ms=t+3*m)=>({종류:'적음',글,ms});
const 시작=상태('만드는중');
const 장=(기록=[],진행='만드는중')=>({id,머리:{상태:진행},전체기록:기록});
const 제안=(선택='첫 시험')=>({구분:'원인',대상:'회귀',선택,내용:'확인',결과:'제안'});
const 원인=(선택='첫 시험')=>({id,구분:'원인',유형:'회귀',코드:지문(id,'원인',선택,'확인','회귀')});
const r=원인(), b=원인('다음 시험');
const 원본=(연결=[r])=>({날,시각:new Date(t).toISOString(),연결,목록:[]});
const 증거=(rows=[r],at=t+2*m)=>구현기록(장(),rows,{날},at).조회문구;
const 전달=적기(증거());
const 적용=(x=r)=>적기('판단적용 '+x.코드+' abcdef1',t+6*m);
const 빈검색=()=>({상태:'정상',후보:new Map()});
function 실행(p,{days=[원본()],now=t+20*m,when=t+4*m,history=new Map(),검색=빈검색,자료='정상',답=[제안(),제안('다음 시험')]}={}) {
  const v=효과집계(days,[p],now,{표시:new Map([[id,new Set(days[0].연결.map(x=>x.코드))]]),
    이력:history,확인:()=>({sha:'a'.repeat(40),ms:when})});
  return 기여집계(v,[p],days,[{날,모델,상태:'성공',목록:답}],now,지문,검색,history,자료);
}

test('표시와 실제 전달을 나누고 설계와 보류, 구현 대기에는 분모가 없다',()=>{
  for(const [진행,사유] of [['설계중','설계 중'],['보류','작업 보류'],['기획됨','구현 대기']]) {
    const p=장([상태(진행),전달],진행);
    assert.equal(구현기록(p,[r],{날},t),undefined);
    const x=실행(p).채택기회;
    assert.equal(x.사유[사유],1); assert.equal(x.기회,0); assert.equal(x.채택률,null);
  }
  assert.equal(구현기록(장(),[],{날},t),undefined);
});
test('미조회 명시, 관측 불가, 판단 보류와 검토 후 미채택을 혼동하지 않는다',()=>{
  for(const [events,사유,n] of [
    [[], '조회 여부 미확인',0],[[적기('판단미조회')],'미조회 명시',0],
    [[적기('판단미채택 '+r.코드)],'조회 여부 미확인',0],
    [[전달],'조회 후 결정 미확인',1],
    [[전달,적기('판단미채택 '+r.코드)],'검토 후 미채택',1]]) {
    const v=실행(장([시작,...events])).채택기회;
    assert.equal(v.사유[사유],1); assert.equal(v.기회,n);
  }
});
test('다른 코드, 시각이 뒤집힌 조회, 적용 후 조회는 채택 기회에서 빼고 기존 적용 증거는 보존한다',()=>{
  for (const 글 of [증거([b]),증거([r],t),증거([r],t+10*m)]) {
    assert.equal(실행(장([시작,적기(글)])).채택기회.기회,0);
  }
  const v=실행(장([시작,적용(),적기(증거(),t+7*m)]));
  assert.equal(v.목록[0].상태,'적용');assert.equal(v.채택기회.사유['채택 경로 미확인'],1);
  assert.equal(v.채택기회.기회,0);
});
test('작업 조회가 고른 날짜와 표시한 추천으로 실제 구현 기록이 만들어진다',async ()=>{
  const p={...장([시작]),제목:'집계',절:new Map()};
  const 계획={id,확인:[{유형:'회귀'}],사례:[]};
  const 기준=await 추천원본(t+2*m,[{...원본(),상태:'성공'}]);
  const 근거=근거안내(p,계획,[],기준.엔진,{목록:[제안()]});
  assert.equal(근거[0].코드,r.코드);
  assert.equal(구현기록(p,근거,기준.추천기준,t+2*m).조회문구,증거());
});
test('전날 새벽 추천은 04시 05분 전까지만 허용하며 나중에 당일 기록이 생겨도 지우지 않는다',()=>{
  const days=[원본(),{...원본(),날:'2026-12-18',시각:'2026-12-18T04:05:00+09:00'}];
  const end=Date.parse(days[1].시각);
  for (const [at,n] of [[end-1,1],[end,0],[end+1,0]]) {
    const 전날={...days[0],상태:'성공'},오늘={상태:'미관측',날:days[1].날};
    assert.equal(새벽기준(at,오늘,전날,'조회 전','성공'),!!n);
    for(const 원본들 of [[전날],days]){
      const v=실행(장([시작,적기(증거([r],at),end)]),{days:원본들,now:end+10*m});
      assert.equal(v.채택기회.기회,n);
    }
  }
});
test('같은 작업의 여러 추천과 재조회는 채택 기회와 수정 및 재지적에 중복 반영하지 않는다',()=>{
  const days=[원본([r,b])],receipt=적기(증거([r,b]));
  const p=장([상태('반영됨',t-m,'고쳐서 통과(3회)'),시작,receipt,receipt,적용(),적용(b),
    상태('반영됨',t+9*m,'고쳐서 통과(1회)')],'반영됨');
  const history=new Map([[id,{검수시각:[t-m,t+9*m],유형시각:new Map([['회귀',[t-m,t+6*m,t+9*m]]])}]]);
  const result=실행(p,{days,history});
  const x=result.모델별[모델];
  assert.equal(x.기회,2);assert.equal(x.채택률,1);assert.equal(x.채택작업,1);
  assert.equal(x.수정횟수,1);assert.equal(x.재지적,1);
  assert.deepEqual(x.수정전후,{작업:1,검수당적용전:3,검수당적용후:1});
  assert.deepEqual(x.동일유형전후,{작업유형:1,적용전:1,적용후:1});
  for (const v of [실행(p,{days}),실행(p,{days,history,자료:'일부 제외'})]) assert.equal(v.채택기회.재지적,null);
});
test('철회와 채택 근거 부족은 적용으로 세지 않는다',()=>{
  const v=실행(장([시작,전달,적용(),적기('판단철회 '+r.코드,t+7*m)]));
  assert.equal(v.채택기회.사유.철회,1);assert.equal(v.채택기회.채택,0);
  const bad=실행(장([시작,전달,적용()]),{when:t-1});
  assert.equal(bad.채택기회.사유['적용 근거 부족'],1);
});
test('한 모델의 여러 경로와 자체 대조, 원본 미확인을 나눈다',()=>{
  const 목록=['guard','fluency','motif','taste'].map((종류,i)=>({종류,판단:i===1?'자체 대조':'추천',우선점검:'문항'+i}));
  const 연결=[r,...목록.map(x=>({id,구분:x.종류,코드:지문(id,x.종류,x.판단,x.우선점검,null)}))];
  const days=[{...원본(연결),모델,목록}];
  const v=실행(장([시작,적기(증거(연결))]),{days});
  assert.equal(v.모델별[모델].기회,4);assert.equal(v.모델별['자체 규칙'].추천,1);
  assert.equal(v.경로별.guard.기회,1);
  목록[0].우선점검='나중에 바뀐 질문';
  assert.equal(실행(장(),{days,답:[]}).모델별['출처 미확인'].추천,2);
});
test('누락 대조 실패는 0건을 확인한 것으로 보고하지 않는다',()=>{
  assert.equal(누락대조('/no-such-dir-invalid',[{처음:t}],t,()=>null).상태,'조회 실패');
});
test('원격 표식과 대상 파일 변경만 있고 판에 적용 기록이 빠지면 후보로 남긴다',ctx=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'adoption-proof-'));
  ctx.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const env={...process.env,GIT_AUTHOR_DATE:new Date(t+4*m).toISOString(),GIT_COMMITTER_DATE:new Date(t+4*m).toISOString()};
  for(const k of Object.keys(env)) if(/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY)$/.test(k)) delete env[k];
  const git=(...args)=>execFileSync('git',['-c','user.name=test','-c','user.email=x@example.invalid','-c','core.hooksPath=.git/none','-c','commit.gpgSign=false',...args],{cwd:root,env,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','-q');
  const file=path.join(root,'docs/오리진/판',id+'.md');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,'# 테스트\n- 상태: 만드는중\n## 만들 것\n- `src/a.js`\n## 기록\n');
  fs.mkdirSync(path.join(root,'src'));fs.writeFileSync(path.join(root,'src/a.js'),'ok');
  git('add','.');git('commit','-qm','실제 변경 [판단 '+r.코드+']');
  const 첫=git('rev-parse','HEAD');
  git('commit','--allow-empty','-qm','빈 커밋 [판단 '+b.코드+']');
  git('update-ref','refs/remotes/origin/master','HEAD');
  const old=process.env.GIT_DIR;
  ctx.after(()=>{ if(old===undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR=old; });
  process.env.GIT_DIR=path.join(root,'other.git');
  const 검색=rows=>누락대조(root,rows,t+12*m,근거조회(root));
  const v=실행(장([시작,전달]),{days:[원본([r,b])],검색});
  assert.equal(v.누락대조,'정상');assert.equal(v.채택기회.채택,0);
  assert.equal(v.채택기회.사유['적용 기록 누락 후보'],1);
  assert.equal(v.목록[0].사용.후보커밋,첫);
});
