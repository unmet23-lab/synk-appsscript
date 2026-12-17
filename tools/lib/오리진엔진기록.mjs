// 운영 PC에서 한국 날짜당 한 번. 일반 조회는 파일만 읽고, 판단과 독립 검수의 결과를 학습 자료로 쓰지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { 일일판단 } from './오리진판단기록.mjs';
import bridge from './판단모델연결.js';
import { 대조SQL, 자체대조, 판단중지, 점검문항, 후속선택, 후속정리 } from './오리진엔진대조.mjs';

const 날짜=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const 기본=path.join(os.homedir(),'SYNK_보안','오리진판단','고유엔진');
function 폴더(test) {
  if (test && (!process.env.NODE_TEST_CONTEXT || !test.dir || path.resolve(test.dir)===기본)) throw Error('TEST_ONLY');
  if (!test && (process.env.NODE_TEST_CONTEXT || process.env.CI)) return null;
  const dir=path.resolve(test?.dir ?? 기본);
  for (let p=dir; p!==path.dirname(p); p=path.dirname(p)) {
    const stat=fs.lstatSync(p,{throwIfNoEntry:false});
    if (stat && !stat.isDirectory()) throw Error('INVALID_DIR');
  }
  return dir;
}

function 읽기(file,날) {
  const st=fs.lstatSync(file,{throwIfNoEntry:false});
  if (!st) return null;
  if (!st.isFile() || st.size>65536) throw Error('INVALID_RECORD');
  const v=JSON.parse(fs.readFileSync(file,'utf8'));
  if (v.판===1 && v.날===날 && v.상태==='집계 확인 필요' && ['원장 조회','입력 대조'].includes(v.사유)) return v;
  if (v.판!==1 || v.날!==날 || !Array.isArray(v.목록) ||
      !Object.keys(bridge.sovereignEngines).every(k=>v.목록.filter(x=>x.종류===k).length===1) ||
      v.목록.length!==4) throw Error('INVALID_RECORD');
  return v;
}

export function 미완료(v) {
  return !!(v?.연결상태 || v?.목록?.some(x=>x.게시학습?.상태==='분류 확인 필요'));
}

function 현재(file,날) {
  const 원본=읽기(file,날);
  return 미완료(원본) ? 읽기(file+'.보완',날)??원본 : 원본;
}

function 분류기록(taste,게시) {
  if (게시?.상태!=='성공') return {상태:'분류 확인 필요',
    사유:['게시 장부','원장 조회','형식별 검증'].includes(게시?.사유)?게시.사유:'분류 준비'};
  return {...게시,대조차이:게시.전체-taste.대조대상};
}

function 연결추가(v,연결하기,보완시각) {
  try {
    const 연결=연결하기(v);
    if (Array.isArray(연결) && Buffer.byteLength(JSON.stringify({...v,연결}))<=62000) {
      v.연결=연결;
      if (보완시각) v.연결시각=보완시각;
      delete v.연결상태;
      return;
    }
  } catch { /* 연결에 실패해도 판단은 보존한다. */ }
  v.연결상태='기획 대조 확인 필요';
}

// 최초 기록은 그대로 두고 빠진 집계만 보완한다. 모델과 자체 규칙은 다시 호출하지 않는다.
async function 보완(v,ms,test,연결하기) {
  const 시각=new Date(ms).toISOString();
  const taste=v.목록.find(x=>x.종류==='taste');
  if (taste.게시학습?.상태==='분류 확인 필요') {
    try {
      let 게시;
      if (test) 게시=(await test.read()).게시;
      else {
        const { tier4Reader }=await import('./tier4-read.mjs');
        const { 게시학습 }=await import('./오리진게시학습.mjs');
        게시=await 게시학습(tier4Reader(),ms);
      }
      taste.게시학습=분류기록(taste,게시);
      if (게시?.상태==='성공') taste.게시학습.보완시각=시각;
    } catch { /* 다음 갱신에서 재시도한다. */ }
  }
  if (v.연결상태 && 연결하기) 연결추가(v,연결하기,시각);
  return v;
}

async function 수집() {
  const { tier4Reader }=await import('./tier4-read.mjs');
  const reader=tier4Reader();
  const rows=await reader.query(대조SQL);
  // 리허설이 안 돼도 일치 검사는 발행된 정책만으로 진행한다. 미조회와 0은 구분한다.
  let engines=[];
  try {
    const { runRehearsal }=await import('../결정론리허설.mjs');
    engines=(await runRehearsal(reader,{allEngines:true})).multiEngine.engines;
  } catch { /* 미조회 */ }
  let 게시;
  try {
    const { 게시학습 }=await import('./오리진게시학습.mjs');
    게시=await 게시학습(reader,Date.now());
  } catch { 게시={상태:'분류 확인 필요'}; }
  return { rows, engines, 게시 };
}

export async function 엔진현황(ms,갱신=false,test,연결하기) {
  const 날=날짜(ms);
  try {
    const dir=폴더(test);
    if (!dir) return {날,상태:'미관측'};
    const file=path.join(dir,날+'.json');
    const previous=현재(file,날);
    if (!갱신 || (previous && !미완료(previous))) return previous??읽기(file+'.failed',날)??{날,상태:'미관측'};
    if ((!test && Math.abs(Date.now()-ms)>600000) || 판단중지(test ? test.env??{} : process.env)) return {날,상태:'중지'};
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const lock=file+'.lock', tmp=file+'.'+randomUUID();
    try { fs.writeFileSync(lock,'',{flag:'wx',mode:0o600}); }
    catch(e) { if (e.code==='EEXIST') return 현재(file,날)??{날,상태:'작업 확인 필요'}; throw e; }
    try {
      const existing=현재(file,날);
      if (existing) {
        if (!미완료(existing)) return existing;
        const before=JSON.stringify(existing);
        const result=await 보완(existing,ms,test,연결하기);
        const data=JSON.stringify(result);
        if (before!==data) {
          if (Buffer.byteLength(data)>65536) throw Error('RECORD_TOO_LARGE');
          fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
          fs.renameSync(tmp,file+'.보완');
        }
        return result;
      }
      let engines,local;
      let 사유='원장 조회';
      try {
        const input=await (test?.read??수집)();
        사유='입력 대조';
        engines=input.engines;
        local=await 자체대조(input.rows,test?.local);
        if (input.게시) {
          const taste=local.find(x=>x.종류==='taste');
          taste.게시학습=분류기록(taste,input.게시);
        }
      } catch {
        // 호출 전 실패만 재시도한다. SQL, 응답이나 예외 본문은 남기지 않는다.
        const failure={판:1,날,시각:new Date(ms).toISOString(),상태:'집계 확인 필요',사유};
        if (!읽기(file+'.failed',날)) {
          fs.writeFileSync(tmp,JSON.stringify(failure),{flag:'wx',mode:0o600});
          fs.renameSync(tmp,file+'.failed');
        }
        return failure;
      }
      for (const x of local) {
        const e=engines?.find(y=>y.engine===bridge.sovereignEngines[x.종류]);
        x.검증=e?{유예중:e.inventory?.waiting??null,적격:e.effectiveSamples,부족:e.missingSamples,규칙후보:e.qualifyingRules}:null;
      }
      const q=점검문항(local), 문항수=Object.keys(q).length;
      const 첫실패=읽기(file+'.failed',날);
      let answer;
      try { answer=문항수 ? await (test?.choose??후속선택)(q) : null; }
      catch { answer={ok:false,reason:'DECISION_CALL_FAILED'}; }
      const 목록=후속정리(local,answer);
      const 상태=목록.some(x=>x.판단==='기존 기준 유지')?'기존 기준 유지':문항수?'성공':'로컬 점검';
      const v={판:1,날,시각:new Date(ms).toISOString(),상태,문항수,목록,기간일:7,첫실패,
        모델:answer?.ok?answer.model:null,입력토큰:answer?.inputTokens??null,
        사유:answer?.ok===false?answer.reason:null};
      if (연결하기) 연결추가(v,연결하기);
      fs.writeFileSync(tmp,JSON.stringify(v),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
      return v;
    } finally { fs.rmSync(tmp,{force:true}); fs.rmSync(lock,{force:true}); }
  } catch { return {날,상태:갱신?'집계 확인 필요':'읽기 실패'}; }
}

// 새벽 구현은 오늘 자료가 하나도 생기기 전까지만 어제의 확정된 원본을 읽는다.
// 날짜만 고른다. 후보와 추천 코드의 일치는 현재 작업으로 다시 계산한다.
const 갱신전=ms=>Math.floor((ms+32400000)%86400000/60000)<4*60+5;
export function 새벽기준(ms,오늘,전날,금일판단,전일판단) {
  if (!갱신전(ms) || 오늘?.날!==날짜(ms) || 오늘.상태!=='미관측' || 금일판단!=='조회 전' ||
      전날?.날!==날짜(ms-86400000) || 전날.상태!=='성공' || 전일판단!=='성공' ||
      미완료(전날) || !Array.isArray(전날.연결) || !전날.연결.length) return false;
  const t=Date.parse(전날.연결시각??전날.시각);
  return Number.isFinite(t) && 날짜(t)===전날.날 && t<=ms;
}

export async function 추천원본(ms,일별,시험) {
  const 오늘=일별?.at(-1)??await 엔진현황(ms,false,시험);
  const 기존={엔진:오늘,조회시각:ms,추천기준:{날:오늘.날,전날사용:false}};
  if (오늘.상태!=='미관측' || 판단중지(시험?.env??process.env) || !갱신전(ms)) return 기존;
  const 이전ms=ms-86400000;
  const 전날=일별?.at(-2)??await 엔진현황(이전ms,false,시험);
  const 현재=await 일일판단([],ms,false,시험),이전=await 일일판단([],이전ms,false,시험);
  if (!새벽기준(ms,오늘,전날,현재.상태,이전.상태)) return 기존;
  return {엔진:전날,조회시각:이전ms,추천기준:{날:전날.날,전날사용:true}};
}

export async function 엔진이력(ms,test) {
  const days=[];
  for (let i=13;i>=0;i--) days.push(await 엔진현황(ms-i*86400000,false,test));
  return days;
}

export function 엔진글(v) {
  if (!v?.목록) return [];
  const 게시=v.목록.find(r=>r.종류==='taste')?.게시학습;
  const 구분=게시?.상태==='성공'?['게시 성과 '+게시.전체+'건 중 '+게시.분류+'건을 플랫폼 '+게시.플랫폼수+'곳, 형식 '+게시.형식수+'가지로 구분했습니다. 분류 보류 '+게시.미분류+'건.'+
    (게시.대조차이?' 자체 규칙 조회와 대상 수가 달라 따로 집계했습니다.':'')+
    (게시.보완시각?' 최초 판단 뒤에 분류를 보완했습니다.':'')]:게시?[게시.상태]:[];
  return 구분.concat(v.목록.map(r=>r.업무+' 최근 7일 '+r.대조대상+'건 중 자체 규칙 응답 '+r.적용가능+
    '건, 기존과 다른 판정 '+r.다른판정+'건. '+(r.우선점검??r.판단)));
}
