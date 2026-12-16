// 운영 PC에서 한국 날짜당 한 번. 일반 조회는 파일만 읽고, 판단과 독립 검수의 결과를 학습 자료로 쓰지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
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
  return { rows, engines };
}

export async function 엔진현황(ms,갱신=false,test) {
  const 날=날짜(ms);
  try {
    const dir=폴더(test);
    if (!dir) return {날,상태:'미관측'};
    const file=path.join(dir,날+'.json');
    const previous=읽기(file,날);
    if (previous || !갱신) return previous??읽기(file+'.failed',날)??{날,상태:'미관측'};
    if ((!test && Math.abs(Date.now()-ms)>600000) || 판단중지(test ? test.env??{} : process.env)) return {날,상태:'중지'};
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const lock=file+'.lock', tmp=file+'.'+randomUUID();
    try { fs.writeFileSync(lock,'',{flag:'wx',mode:0o600}); }
    catch(e) { if (e.code==='EEXIST') return 읽기(file,날)??{날,상태:'작업 확인 필요'}; throw e; }
    try {
      const existing=읽기(file,날);
      if (existing) return existing;
      let engines,local;
      let 사유='원장 조회';
      try {
        const input=await (test?.read??수집)();
        사유='입력 대조';
        engines=input.engines;
        local=await 자체대조(input.rows,test?.local);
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
      fs.writeFileSync(tmp,JSON.stringify(v),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
      return v;
    } finally { fs.rmSync(tmp,{force:true}); fs.rmSync(lock,{force:true}); }
  } catch { return {날,상태:갱신?'집계 확인 필요':'읽기 실패'}; }
}

export async function 엔진이력(ms,test) {
  const days=[];
  for (let i=13;i>=0;i--) days.push(await 엔진현황(ms-i*86400000,false,test));
  return days;
}

export function 엔진글(v) {
  if (!v?.목록) return [];
  return v.목록.map(r=>r.업무+' 최근 7일 '+r.대조대상+'건 중 자체 규칙 응답 '+r.적용가능+
    '건, 기존과 다른 판정 '+r.다른판정+'건. '+(r.우선점검??r.판단));
}
